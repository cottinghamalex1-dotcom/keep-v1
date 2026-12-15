import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/view")({
  beforeLoad: () => { throw redirect({ href: "/view.html", statusCode: 302 }); },
});
