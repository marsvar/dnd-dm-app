import { redirect } from "next/navigation";

/** The builder is the encounters page itself. Kept for old links. */
export default function BuilderPage() {
  redirect("/encounters");
}
