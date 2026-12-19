import { snapshot } from "../snapshot";

export const dynamic = "force-dynamic";

export function GET() {
  return snapshot("results");
}
