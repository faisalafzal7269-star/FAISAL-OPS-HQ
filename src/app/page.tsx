import { OpsApp } from "@/components/ops-app";
import { getDemoState } from "@/lib/demo";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const state = getDemoState();
  return (
    <OpsApp
      demo={state.demo}
      demoReason={state.reason === "forced" ? "forced" : "missing"}
      ownerEmail={process.env.OWNER_EMAIL ?? ""}
    />
  );
}
