import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { projectAttachments } from "@/db/schema";
import { authorizePermissionApi } from "@/lib/auth";
import { storageGet } from "@/lib/file-storage";

// On Vercel the Blob store is private, so the blob's own URL can't be
// opened directly by the browser — it requires the Authorization header
// the SDK adds server-side. This route is that server-side hop: check the
// person can actually view this project, then stream the file through —
// from Vercel Blob or the VPS's local storage, whichever this deployment
// uses (see lib/file-storage.ts).
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
  const auth = await authorizePermissionApi("projects.view");
  if (!auth.ok) return auth.response;

  const { id: projectId, attachmentId } = await params;

  const [attachment] = await db
    .select()
    .from(projectAttachments)
    .where(and(eq(projectAttachments.id, attachmentId), eq(projectAttachments.projectId, projectId)))
    .limit(1);

  if (!attachment) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  const result = await storageGet(attachment.fileUrl);
  if (!result) {
    return NextResponse.json({ error: "File not found in storage." }, { status: 404 });
  }

  return new NextResponse(result.stream, {
    headers: {
      "Content-Type": attachment.contentType || result.contentType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${attachment.fileName}"`,
    },
  });
}
