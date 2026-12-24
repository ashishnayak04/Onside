import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { spawn } from "child_process";
import path from "path";
import { queryOne } from "@/lib/db";

export async function POST() {
  try {
    await requireAdmin();
    if(process.env.ENABLE_LOCAL_PIPELINE !== "true") return NextResponse.json({ error: "Use the configured scheduled worker" }, { status: 503 });
    const running = await queryOne<{ id: string }>(
      `SELECT id FROM pipeline_runs WHERE status = 'running' AND started_at > NOW() - INTERVAL '10 minutes' LIMIT 1`
    );
    if (running) {
      return NextResponse.json(
        { status: "already_running", run_id: running.id },
        { status: 409 }
      );
    }

    const pipelineDir = path.resolve(process.cwd(), "..", "pipeline");
    const pyExe = process.env.PIPELINE_PYTHON || path.join(pipelineDir, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

    const child = spawn(pyExe, ["run_pipeline.py", "--skip-historical", "--skip-live"], {
      cwd: pipelineDir,
      env: { ...process.env },
      detached: true,
      stdio: "ignore",
    });
    await new Promise<void>((resolve, reject) => { child.once("spawn", resolve); child.once("error", reject); });
    child.unref();

    return NextResponse.json({ status: "started" }, { status: 202 });
  } catch (e) {
    if (e instanceof Error && ["Unauthorized","Forbidden"].includes(e.message)) return NextResponse.json({error:e.message}, {status:e.message === "Unauthorized" ? 401 : 403});
    console.error("POST /api/pipeline/run failed:", e);
    return NextResponse.json({ error: "Failed to start pipeline" }, { status: 500 });
  }
}
