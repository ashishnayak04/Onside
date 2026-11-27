import { NextResponse } from "next/server";
import { spawn } from "child_process";
import path from "path";
import { queryOne } from "@/lib/db";

export async function POST() {
  try {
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
    const pyExe = path.join(pipelineDir, ".venv", "Scripts", "python.exe");

    const child = spawn(pyExe, ["run_pipeline.py", "--skip-historical", "--skip-live"], {
      cwd: pipelineDir,
      env: { ...process.env },
      detached: true,
      stdio: "ignore",
    });
    child.unref();

    return NextResponse.json({ status: "started" }, { status: 202 });
  } catch (e) {
    console.error("POST /api/pipeline/run failed:", e);
    return NextResponse.json({ error: "Failed to start pipeline" }, { status: 500 });
  }
}
