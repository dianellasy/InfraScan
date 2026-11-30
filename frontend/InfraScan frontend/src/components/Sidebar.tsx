import infrascanLogo from '../assets/infrascan.svg';

// reuse the existing account controls and sign-out action
import { AccountMenu } from '../TopBar.tsx';

// reuse the existing auth and role system from backend
// routes are determined by the role of the user, which is stored in the JWT token
import {
    isPrivileged,
    useAuth,
} from "../auth/AuthContext.ts";

import type { Route } from "../routing.ts";
import { Icon, type IconName } from "./Icon.tsx";

import "./Sidebar.css";

// each sidebar item has label, icon, and route
type SidebarItem = {
    label: string;
    href: string;
    icon: IconName;
    routes: Route["name"][]; // array of routes that can see this item
    privileged?: boolean; // if true, only privileged users can see this item
};

// use the existing route system
const NAV_ITEMS: SidebarItem[] = [
    {
        label: "Overview",
        href: "#/overview",
        icon: "overview",
        routes: ["overview"],
    },
    {
        label: "Detections",
        href: "#/detections",
        icon: "list",
        routes: ["detections", "detection"],
        privileged: true,
    },
    {
        label: "Upload",
        href: "#/",
        icon: "upload",
        routes: ["upload"],
    },
    {
        label: "Issue Map",
        href: "#/map",
        icon: "map",
        routes: ["map", "issue"],
    },
    {
        label: "Review queue",
        href: "#/review",
        icon: "review",
        routes: ["review"],
    },
];

type SidebarProps = {
    route: Route["name"];
};

export function Sidebar({ route }: SidebarProps) {

    // reads the curr user from existing auth context
    const auth = useAuth();

    // keep role-based access control with TopBar
    // auth should be available in actual app, but if not, show all items
    const visibleItems = NAV_ITEMS.filter(
        (item) =>
            !item.privileged ||
            (auth !== null && isPrivileged(auth.user))
    );

    return (
        <aside className="workspace-sidebar">

            {/* Project Branding */}
            <a
                href="#/overview"
                className="sidebar-brand"
                aria-label="InfraScan home"
            >
                <img src={infrascanLogo} alt="" />
                <span className="sidebar-brand-text">
                    <span>InfraScan</span>
                    <small>Road condition intelligence</small>
                </span>
            </a>

            {/* DISPLAY ONLY: Workspace Information */}
            <section className="sidebar-workspace">
                <Icon name="pin" size={16} />
                <span>
                    <span className="workspace-name">Municipal workspace</span>
                    <strong>Fullerton, CA</strong>
                </span>
            </section>

            {/* Application Navigation */}
            <nav
                className="sidebar-navigation"
                aria-label="Workspace navigation"
            >
                <p className="sidebar-caption">Operations</p>

                {visibleItems.map((item) => {
                    // the curr route determines which item is active
                    const isActive = item.routes.includes(route);

                    return (
                        <a
                            key={item.href}
                            href={item.href}
                            className={
                                isActive
                                    ? "sidebar-link active"
                                    : "sidebar-link"
                            }
                            aria-current={isActive ? "page" : undefined}
                        >
                            <Icon name={item.icon} />
                            <span>{item.label}</span>
                        </a>
                    );
                })}
            </nav>

            {/* User Account Section */}
            <div className="sidebar-footer">
                <AccountMenu />
            </div>
        </aside>
    );
}
