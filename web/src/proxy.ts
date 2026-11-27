import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth-token";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get("onside_token")?.value;
  const user = token ? verifyToken(token) : null;

  // V0 Personal-Tool Mode: main app routes and data APIs are directly accessible
  // without a login gate. Only /admin and /api/admin require super_admin auth.
  const isAdminPage = pathname.startsWith("/admin");
  const isAdminApi = pathname.startsWith("/api/admin");

  if (!isAdminPage && !isAdminApi) {
    if (pathname === "/login" && user) {
      return NextResponse.redirect(
        new URL(user.role === "super_admin" ? "/admin" : "/", request.url)
      );
    }
    return NextResponse.next();
  }

  if (!user) {
    if (isAdminApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (user.role !== "super_admin") {
    if (isAdminApi) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
