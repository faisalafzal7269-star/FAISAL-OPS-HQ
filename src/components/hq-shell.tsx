import { redirect } from "next/navigation";
import { OpsApp } from "@/components/ops-app";
import { auth } from "@/lib/auth";
import { getDemoState, isOwnerEmail } from "@/lib/demo";
import type { WorkspaceId } from "@/lib/types";

export async function HqShell({ initialWorkspace = "support" }: { initialWorkspace?: WorkspaceId }) {
  const state = getDemoState();
  if (!state.demo) {
    const session = await auth();
    if (!isOwnerEmail(session?.user?.email)) redirect("/login");
  }
  return (
    <OpsApp
      demo={state.demo}
      demoReason={state.reason === "forced" ? "forced" : "missing"}
      ownerEmail={process.env.OWNER_EMAIL ?? ""}
      initialWorkspace={initialWorkspace}
    />
  );
}
