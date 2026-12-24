"""Stream Brazilian OSM fuel nodes and way centers to build-fuel.mjs."""

import json
import sys

import osmium as osm


def stations(path, kind):
    return osm.FileProcessor(path, kind).with_filter(
        osm.filter.TagFilter(("amenity", "fuel"))
    )


def emit(tags, lat, lon):
    print(json.dumps({"tags": tags, "lat": lat, "lon": lon}, ensure_ascii=False))


def extract(path):
    header = osm.io.Reader(path).header()
    print(json.dumps({"timestamp": header.get("osmosis_replication_timestamp")}))

    for node in stations(path, osm.osm.NODE):
        emit(dict(node.tags), node.location.lat, node.location.lon)

    # Keep only node references used by fuel polygons, not the entire country.
    ways = []
    ids = set()
    for way in stations(path, osm.osm.WAY):
        refs = [node.ref for node in way.nodes]
        ids.update(refs)
        ways.append((dict(way.tags), refs))

    nodes = {
        node.id: (node.location.lat, node.location.lon)
        for node in osm.FileProcessor(path, osm.osm.NODE).with_filter(osm.filter.IdFilter(ids))
    }
    for tags, refs in ways:
        if not refs or any(ref not in nodes for ref in refs):
            continue
        lat, lon = zip(*(nodes[ref] for ref in refs))
        emit(tags, (min(lat) + max(lat)) / 2, (min(lon) + max(lon)) / 2)

    print(json.dumps({"complete": True}))


if __name__ == "__main__":
    extract(sys.argv[1])
