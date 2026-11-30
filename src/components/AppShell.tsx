import { Link, useRouterState, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Activity, FolderKanban, Settings, Zap, Bot, ShieldCheck, History, Sparkles, FlaskConical, Route as RouteIcon, Users, BookUser, Crown, LogOut, BarChart3, Menu, ArrowLeft, Home, Loader2, Smartphone, Upload, Globe, Bell, Database, Inbox, Bug as BugIcon, GitBranch } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { RunAgentDialog } from "@/components/RunAgentDialog";
import { pendingApprovalCount, useAgentsVersion, useMounted } from "@/lib/agent-store";
import { useAuth } from "@/hooks/useAuth";
import { LovableBadge } from "@/components/LovableBadge";

import { useSubscription } from "@/lib/subscription";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type NavItem = { to: string; label: string; icon: typeof Activity; badge?: boolean; ownerOnly?: boolean };

const nav: NavItem[] = [
  { to: "/", label: "Dashboard", icon: Activity },
  { to: "/apps", label: "My Apps", icon: Smartphone },
  { to: "/apps/published", label: "Published Apps", icon: Globe },
  { to: "/notifications", label: "Push Notifications", icon: Bell },
  { to: "/data", label: "Data Manager", icon: Database },
  { to: "/submissions", label: "Submissions", icon: Inbox },
  { to: "/qa", label: "Walkthrough Wizard QAOS", icon: Sparkles },
  { to: "/qa/projects", label: "Test projects", icon: FlaskConical },
  { to: "/bugs", label: "Bugs", icon: BugIcon },
  { to: "/qa/ci", label: "CI integration", icon: GitBranch },

  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/agents", label: "Agents", icon: Bot },
  { to: "/roster/agents", label: "Agent roster", icon: BookUser },
  { to: "/roster/personas", label: "Persona roster", icon: Users },
  { to: "/agents/approvals", label: "Approvals", icon: ShieldCheck, badge: true },
  { to: "/history", label: "Beta history", icon: History },
  { to: "/pathways", label: "Pathways", icon: RouteIcon },
  { to: "/analytics", label: "Analytics", icon: BarChart3, ownerOnly: true },
  { to: "/upgrade", label: "Upgrade", icon: Crown },
  { to: "/settings", label: "Settings", icon: Settings },
];

function sectionLabel(path: string): string {
  if (path === "/") return "Dashboard";
  const match = nav.find((n) => n.to !== "/" && (path === n.to || path.startsWith(n.to + "/")));
  return match?.label ?? "Workspace";
}


// Shared by the desktop sidebar and the phone menu (phones had no navigation at all: the
// sidebar is hidden below md, 2026-11-30).
function NavLinks({ items, path, pending, onNavigate }: { items: NavItem[]; path: string; pending: number; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1 px-3 py-2">
          {items.map((n) => {
            const active =
              n.to === "/"
                ? path === "/"
                : n.to === "/agents"
                  ? path === "/agents" || (path.startsWith("/agents/") && !path.startsWith("/agents/approvals") && !path.startsWith("/agents/history"))
                  : path === n.to || path.startsWith(n.to + "/");
            return (
              <Link
                key={n.to}
                to={n.to as never}
                onClick={onNavigate}
                className={cn(
                  "group relative flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-all",
                  active
                    ? "bg-gradient-to-r from-[color:var(--neon)]/15 to-[color:var(--neon-2)]/15 text-foreground ring-neon"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-foreground",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <n.icon className={cn("h-4 w-4 transition-transform group-hover:scale-110", active && "text-[color:var(--neon)]")} />
                  {n.label}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="beta-pill scale-75 origin-right opacity-70">β</span>
                  {n.badge && pending > 0 && (
                    <span className="rounded-full bg-accent/30 px-1.5 text-xs font-semibold text-accent-foreground ring-1 ring-accent/50">
                      {pending}
                    </span>
                  )}
                </span>
              </Link>
            );
          })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useAgentsVersion();
  const mounted = useMounted();
  const pending = mounted ? pendingApprovalCount() : 0;
  const section = sectionLabel(path);
  const { user, loading: authLoading, signOut } = useAuth();
  const { isOwner, active, runsRemaining, email } = useSubscription();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      toast.info("Sign in to continue", { id: "auth-required" });
    }
  }, [authLoading, user]);

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!user) {
    const redirect = typeof window !== "undefined" ? window.location.pathname + window.location.search : "/";
    return <Navigate to="/auth" search={{ redirect }} replace />;
  }

  const visibleNav = nav.filter((n) => !n.ownerOnly || isOwner);

  return (
    <div className="relative min-h-screen text-foreground">
      {/* Decorative orbs for depth */}
      <div aria-hidden className="pointer-events-none fixed -left-32 top-10 -z-0 h-80 w-80 rounded-full bg-[color:var(--neon)] opacity-20 blur-3xl floaty" />
      <div aria-hidden className="pointer-events-none fixed right-[-6rem] top-1/3 -z-0 h-96 w-96 rounded-full bg-[color:var(--neon-2)] opacity-20 blur-3xl floaty" />

      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-sidebar-border md:flex md:flex-col glass">
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl btn-3d">
            <Zap className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight gradient-text">Walkthrough Wizard</span>
              <span className="beta-pill">Beta</span>
            </div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">QAOS · v0.3</div>
          </div>
        </div>

        <NavLinks items={visibleNav} path={path} pending={pending} />

        <div className="mt-auto space-y-3 px-3 pb-4">
          <RunAgentDialog />
          <div className="rounded-lg border border-border/60 px-3 py-2 text-[11px] text-muted-foreground glass">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-semibold text-foreground">{email ?? "Signed in"}</span>
              <button onClick={signOut} title="Sign out" className="text-muted-foreground hover:text-foreground">
                <LogOut className="h-3 w-3" />
              </button>
            </div>
            <div className="mt-1">
              {isOwner ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  <Crown className="h-2.5 w-2.5" /> Owner · unlimited
                </span>
              ) : active ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                  <Sparkles className="h-2.5 w-2.5" /> Pro
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                  Trial · {runsRemaining} left
                </span>
              )}
            </div>
            <div className="mt-2 flex justify-end"><ThemeToggle /></div>
          </div>
          <div className="rounded-lg border border-border/60 px-3 py-2 text-[11px] text-muted-foreground glass">
            <div className="flex items-center gap-1.5">
              <FlaskConical className="h-3 w-3 text-[color:var(--neon-2)]" />
              <span className="font-semibold tracking-wide">BETA TESTING</span>
            </div>
            <p className="mt-1 leading-snug">Every tab, section, and flow is under active beta.</p>
          </div>
        </div>
      </aside>


      <main className="relative z-10 md:pl-64">
        {/* Sticky beta header for every page/section */}
        <div className="sticky top-0 z-10 border-b border-border/60 glass">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 min-w-0">
              <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                <SheetTrigger asChild>
                  <button aria-label="Open menu" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border/60 hover:bg-accent md:hidden">
                    <Menu className="h-5 w-5" />
                  </button>
                </SheetTrigger>
                <SheetContent side="left" className="w-72 overflow-y-auto p-0">
                  <SheetHeader className="px-5 pt-5 text-left">
                    <SheetTitle className="gradient-text">Walkthrough Wizard</SheetTitle>
                  </SheetHeader>
                  <NavLinks items={visibleNav} path={path} pending={pending} onNavigate={() => setMenuOpen(false)} />
                  <div className="px-3 pb-6 pt-2">
                    <button onClick={() => { setMenuOpen(false); signOut(); }} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/50">
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                </SheetContent>
              </Sheet>
              {path !== "/" && (
                <button
                  aria-label="Go back"
                  onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign("/"))}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border/60 hover:bg-accent"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
              )}
              {path !== "/" && (
                <Link to="/" aria-label="Home" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border/60 hover:bg-accent">
                  <Home className="h-5 w-5" />
                </Link>
              )}
              <div className="hidden h-2 w-2 shrink-0 rounded-full bg-[color:var(--neon)] pulse-dot sm:flex" />
              <div className="min-w-0">
                <div className="truncate text-xs uppercase tracking-[0.18em] text-muted-foreground">Walkthrough Wizard QAOS</div>
                <div className="truncate text-sm font-semibold">{section}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="beta-pill hidden sm:inline-flex">Beta · {section}</span>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">{children}</div>

        <footer className="border-t border-border/60 py-4">
          <div className="mx-auto flex max-w-6xl justify-center px-4 sm:px-6 md:justify-end lg:px-8">
            <LovableBadge />
          </div>
        </footer>
      </main>

    </div>
  );
}
