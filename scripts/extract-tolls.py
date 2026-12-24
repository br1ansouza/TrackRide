import json
import sys
import osmium as osm


def extract(path):
    header = osm.io.Reader(path).header()
    tags = osm.filter.TagFilter(
        ("barrier", "toll_booth"), ("barrier", "toll_gantry"), ("highway", "toll_gantry")
    )
    points = sorted({
        (round(node.location.lat, 6), round(node.location.lon, 6))
        for node in osm.FileProcessor(path, osm.osm.NODE).with_filter(tags)
        if node.tags.get("access") != "private" and node.tags.get("motorcycle") != "no"
    })
    if not points:
        raise ValueError("Extrato sem pedágios")
    print(json.dumps({"timestamp": header.get("osmosis_replication_timestamp"), "points": points}))


if __name__ == "__main__":
    extract(sys.argv[1])
