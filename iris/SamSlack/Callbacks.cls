/// Score synthetic follow-up events against delivered SCO shipments. Read-only.
Class SamSlack.Callbacks Extends %RegisteredObject
{
ClassMethod Report(events As %String) As %String [ Language = python ]
{
    import iris, json, statistics
    from datetime import datetime, timedelta
    records = json.loads(events)
    if not isinstance(records, list) or not 1 <= len(records) <= 500:
        raise ValueError("Expected 1-500 calls")
    shipments = {uid: (supplier, name, str(shipped)[:10]) for uid, supplier, name, shipped in iris.sql.exec("""
        SELECT s.uid, s.supplierId, p.name, s.actualShipDate FROM SC_Data.SupplyShipment s
        JOIN SC_Data.Supplier p ON p.uid=s.supplierId
        WHERE s.deliveredDateTime < '2026-12-11 00:00:00'
    """)}
    seen = set()
    groups = {}
    for row in records:
        key = row["shipment"]
        if key in seen or key not in shipments:
            raise ValueError("Unknown or duplicate historical shipment")
        seen.add(key)
        supplier, name, shipped = shipments[key]
        when = datetime.fromisoformat(row["requested"])
        if supplier != row["supplier"] or when.date().isoformat() != shipped:
            raise ValueError("Call does not match the shipment")
        reply = row["replied"]
        delay = None
        if reply is not None:
            delta = datetime.fromisoformat(reply) - when
            if not timedelta(0) <= delta <= timedelta(hours=2) or delta.total_seconds() % 60:
                raise ValueError("Invalid callback interval")
            delay = int(delta.total_seconds() // 60)
        groups.setdefault(name, []).append(delay)
    result = []
    for name, times in sorted(groups.items()):
        replies = [n for n in times if n is not None]
        within = sum(n <= 30 for n in replies)
        result.append(dict(name=name, calls=len(times), within=within,
                           unanswered=len(times)-len(replies),
                           median=statistics.median(replies) if replies else None))
    return json.dumps(result, separators=(",", ":"))
}

ClassMethod Demo() As %String [ Language = python ]
{
    import iris
    with open("/tmp/sam-callbacks.json", encoding="utf-8") as f:
        return iris.cls("SamSlack.Callbacks").Report(f.read())
}
}
