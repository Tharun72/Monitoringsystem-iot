import csv
import io
import math
from datetime import datetime, timezone
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from app.api.deps import get_container
from app.container import AppContainer
from app.database import session_scope
from app.models import Config, Reading
from app.schemas import ReadingRecordOut, ReadingsPageOut, SourceType, StatsOut, StatusDistributionItem
from app.services.classifier import compute_water_level_cm

router = APIRouter(tags=["readings"])

LEVEL_PRIORITY = {"CRITICAL": 3, "WATCH": 2, "SAFE": 1, "UNKNOWN": 0}


def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get("/readings", response_model=ReadingsPageOut)
def list_readings(
    source: Optional[SourceType] = Query(None),
    start: Optional[datetime] = Query(None),
    end: Optional[datetime] = Query(None),
    limit: int = Query(500, ge=1, le=5000),
    offset: int = Query(0, ge=0),
    downsample_s: Optional[float] = Query(None, ge=1.0, le=86400.0),
    order: Literal["asc", "desc"] = Query("asc"),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = source or container.pipeline.active_mode
    start_utc = _to_utc(start)
    end_utc = _to_utc(end)

    with session_scope(container.session_factory) as session:
        q = session.query(Reading).filter(Reading.source == target_source)
        if start_utc is not None:
            q = q.filter(Reading.timestamp >= start_utc)
        if end_utc is not None:
            q = q.filter(Reading.timestamp <= end_utc)

        if downsample_s is None:
            total = q.count()
            q_ordered = q.order_by(
                Reading.timestamp.desc() if order == "desc" else Reading.timestamp.asc()
            )
            rows = q_ordered.offset(offset).limit(limit).all()
            items = [
                ReadingRecordOut(
                    id=r.id,
                    distance_cm=r.distance_cm,
                    level=r.level,
                    valid=r.valid,
                    timestamp=r.timestamp,
                    source=r.source,  # type: ignore[arg-type]
                )
                for r in rows
            ]
            return ReadingsPageOut(source=target_source, total=total, items=items)

        # Downsampled buckets preserving missing-data gaps
        rows = q.order_by(Reading.timestamp.asc()).all()
        buckets: Dict[int, List[Reading]] = {}
        for r in rows:
            epoch = r.timestamp.timestamp()
            b_idx = int(math.floor(epoch / downsample_s))
            buckets.setdefault(b_idx, []).append(r)

        downsampled: List[ReadingRecordOut] = []
        for b_idx in sorted(buckets.keys()):
            b_rows = buckets[b_idx]
            valid_dists = [r.distance_cm for r in b_rows if r.valid and r.distance_cm is not None]
            worst_level = max(b_rows, key=lambda r: LEVEL_PRIORITY.get(r.level, 0)).level
            bucket_ts = datetime.fromtimestamp(b_idx * downsample_s, tz=timezone.utc)
            if valid_dists:
                avg_d = round(sum(valid_dists) / len(valid_dists), 2)
                min_d = round(min(valid_dists), 2)
                max_d = round(max(valid_dists), 2)
                is_valid = True
            else:
                avg_d = None
                min_d = None
                max_d = None
                is_valid = False
                worst_level = "UNKNOWN"

            downsampled.append(
                ReadingRecordOut(
                    id=None,
                    distance_cm=avg_d,
                    min_distance_cm=min_d,
                    max_distance_cm=max_d,
                    level=worst_level,
                    valid=is_valid,
                    timestamp=bucket_ts,
                    source=target_source,
                )
            )

        if order == "desc":
            downsampled.reverse()
        total = len(downsampled)
        return ReadingsPageOut(
            source=target_source,
            total=total,
            items=downsampled[offset : offset + limit],
        )


@router.get("/stats", response_model=StatsOut)
def get_stats(
    source: Optional[SourceType] = Query(None),
    start: Optional[datetime] = Query(None),
    end: Optional[datetime] = Query(None),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = source or container.pipeline.active_mode
    start_utc = _to_utc(start)
    end_utc = _to_utc(end)

    with session_scope(container.session_factory) as session:
        cfg = session.query(Config).filter(Config.source == target_source).one()
        q = session.query(Reading).filter(Reading.source == target_source)
        if start_utc is not None:
            q = q.filter(Reading.timestamp >= start_utc)
        if end_utc is not None:
            q = q.filter(Reading.timestamp <= end_utc)

        rows = q.order_by(Reading.timestamp.asc()).all()

    total_readings = len(rows)
    valid_dists = [r.distance_cm for r in rows if r.valid and r.distance_cm is not None]
    valid_readings = len(valid_dists)

    if total_readings == 0:
        return StatsOut(
            source=target_source,
            total_readings=0,
            valid_readings=0,
            min_distance_cm=None,
            max_distance_cm=None,
            avg_distance_cm=None,
            distribution=[],
        )

    max_step_s = max(cfg.stale_after_s, cfg.persist_interval_s * 3.0)
    level_seconds: Dict[str, float] = {"SAFE": 0.0, "WATCH": 0.0, "CRITICAL": 0.0, "UNKNOWN": 0.0}

    for idx, r in enumerate(rows):
        if idx + 1 < total_readings:
            raw_dt = (rows[idx + 1].timestamp - r.timestamp).total_seconds()
            dt = max(0.0, min(raw_dt, max_step_s))
        else:
            dt = cfg.persist_interval_s
        lvl = r.level if r.valid and r.level in level_seconds else "UNKNOWN"
        level_seconds[lvl] += dt

    total_s = sum(level_seconds.values())
    distribution = [
        StatusDistributionItem(
            level=lvl,
            seconds=round(secs, 2),
            percent=round((secs / total_s) * 100.0, 2) if total_s > 0 else 0.0,
        )
        for lvl, secs in level_seconds.items()
    ]

    return StatsOut(
        source=target_source,
        total_readings=total_readings,
        valid_readings=valid_readings,
        min_distance_cm=round(min(valid_dists), 2) if valid_dists else None,
        max_distance_cm=round(max(valid_dists), 2) if valid_dists else None,
        avg_distance_cm=round(sum(valid_dists) / valid_readings, 2) if valid_dists else None,
        distribution=distribution,
    )


@router.get("/export.csv")
def export_csv(
    source: Optional[SourceType] = Query(None),
    start: Optional[datetime] = Query(None),
    end: Optional[datetime] = Query(None),
    container: AppContainer = Depends(get_container),
):
    target_source: SourceType = source or container.pipeline.active_mode
    start_utc = _to_utc(start)
    end_utc = _to_utc(end)

    with session_scope(container.session_factory) as session:
        cfg = session.query(Config).filter(Config.source == target_source).one()
        q = session.query(Reading).filter(Reading.source == target_source)
        if start_utc is not None:
            q = q.filter(Reading.timestamp >= start_utc)
        if end_utc is not None:
            q = q.filter(Reading.timestamp <= end_utc)
        rows = q.order_by(Reading.timestamp.asc()).all()
        sensor_height = cfg.sensor_height_cm

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["id", "timestamp_utc", "source", "distance_cm", "water_level_cm", "level", "valid"]
    )
    for r in rows:
        water = compute_water_level_cm(r.distance_cm, sensor_height) if r.valid else None
        writer.writerow(
            [
                r.id,
                r.timestamp.isoformat(),
                r.source,
                f"{r.distance_cm:.2f}" if r.distance_cm is not None else "",
                f"{water:.2f}" if water is not None else "",
                r.level,
                str(r.valid).lower(),
            ]
        )

    buf.seek(0)
    filename = f"drainage_{target_source}_readings.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
