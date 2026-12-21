import { notFound } from "next/navigation";

// Keep unmatched paths inside the locale layout and its Barynt 404 boundary.
export default function MissingPage() {
  notFound();
}
