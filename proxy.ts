import { staffConsoleAccess } from "@/lib/studio-staff-console";
import { NextResponse, type NextRequest } from "next/server";
import { verifySessionToken } from "@/lib/auth/token";
import { SESSION_COOKIE, sessionFromCookie } from "@/lib/auth/session";

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/api/admin/auth/login") return NextResponse.next();
  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  if (request.method === "POST" && request.nextUrl.pathname === "/api/admin/auth/logout" && verifySessionToken(cookie)) {
    return NextResponse.next();
  }
  const session = await sessionFromCookie(cookie);
  if (session) {
    const path = request.nextUrl.pathname;
    if (session.role === "VIEWER") {
      // The Console route checks its own workspace and market grant before reading data.
      if (path === "/admin/operations-console/today" && await staffConsoleAccess(session)) return NextResponse.next();
      if ((path === "/admin" || path === "/admin/sop-library") && ["GET", "HEAD"].includes(request.method)) return NextResponse.next();
      return new NextResponse("Forbidden", { status: 403, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.next();
  }
  if (request.nextUrl.pathname.startsWith("/api/admin")) return NextResponse.json({ success: false, error: "Authentication required." }, { status: 401 });
  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] };
