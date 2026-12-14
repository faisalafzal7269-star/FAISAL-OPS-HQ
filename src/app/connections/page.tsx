import { HqShell } from "@/components/hq-shell";

export const dynamic = "force-dynamic";

export default function ConnectionsPage() {
  return <HqShell initialWorkspace="connections" />;
}
