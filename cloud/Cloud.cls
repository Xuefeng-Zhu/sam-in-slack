Class SamSlack.Cloud Extends %RegisteredObject
{

ClassMethod Init() As %Status
{
    set sc=##class(Rush.DevCloud).Init()
    quit:$$$ISERR(sc) sc
    do ..Launch()
    quit 1
}

ClassMethod Launch() [ Language = python ]
{
    import os, subprocess
    if os.environ.get("RUSH_READ_ONLY") != "1":
        raise RuntimeError("Sam requires a read-only backend")
    keys = ("SLACK_APP_TOKEN", "SLACK_BOT_TOKEN", "SAM_ENABLE_SOCKET")
    env = {k: os.environ[k] for k in keys if k in os.environ}
    with open("/sam/.runtime/start.log", "ab") as log:
        subprocess.Popen(["/usr/local/bin/node", "cloud/start.mjs"],
                         cwd="/sam", env=env, start_new_session=True,
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log)
}
}
