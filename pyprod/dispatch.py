"""Deliver IRIS callback scorecards to the Slack reader without Slack credentials."""
from intersystems_pyprod import Production, ServiceItem, OperationItem

iris_package_name = "SamBridge"


class Dispatch(Production):
    description = "Warehouse callback report to Sam's read-only inbox"
    services = [
        ServiceItem(
            "WarehouseExport", "EnsLib.File.PassthroughService",
            host_settings={"TargetConfigNames": "SlackInbox"},
            adapter_settings={
                "FilePath": "/tmp/sam-bridge/in/",
                "FileSpec": "*.json",
                "CallInterval": 1,
                "DeleteFromServer": 1,
            },
        )
    ]
    operations = [
        OperationItem(
            "SlackInbox", "EnsLib.File.PassthroughOperation",
            adapter_settings={"FilePath": "/tmp/sam-bridge/out/"},
        )
    ]
