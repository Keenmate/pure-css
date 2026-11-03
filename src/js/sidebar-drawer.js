/**
 * Pure CSS — Sidebar Drawer
 *
 * Opens and closes the sidebar when it is a DRAWER: in the mobile layout
 * (pureCss.viewport.breakpoint === 'mobile') and in the desktop "overlay" mode
 * (`body.sidebar-overlay`, the sidebar floats over the content). The CSS for
 * both lives in _layout-responsive.scss; the open state is `body.sidebar-visible`
 * (the scrim is body::before).
 *
 * The drawer is an overlay layer (pureCss.overlay), so it behaves like every
 * other overlay: the page behind is scroll-locked (iOS-safe), Esc closes it, a
 * press outside the sidebar (on the scrim) closes it, the burger gets
 * aria-expanded and focus goes back to it on close. Crossing the mobile
 * breakpoint closes it.
 *
 * Desktop push-mode hide / icon-collapse is NOT a drawer — that stays app
 * logic (it persists a preference); call `isDrawerMode()` to pick the branch:
 *
 *   function toggleSidebar() {
 *     var drawer = pureCss.components.sidebarDrawer;
 *     if (drawer.isDrawerMode()) drawer.toggle();
 *     else document.body.classList.toggle('sidebar-hidden');
 *   }
 *
 * Needs pure-css.js loaded first (the overlay stack).
 *
 * Public API (pureCss.components.sidebarDrawer): open, close, toggle, isOpen,
 * isDrawerMode. Emits `sidebar:drawer` ({ open }) on the pureCss event bus.
 */
(function () {
    'use strict';

    var pc = (window.pureCss = window.pureCss || {});
    pc.components = pc.components || {};
    if (pc.components.sidebarDrawer) return;

    function isMobile() {
        return pc.viewport.breakpoint === 'mobile';
    }
    function sidebar() {
        return document.querySelector('.pc-layout__sidebar');
    }
    function burgers() {
        return Array.prototype.slice.call(document.querySelectorAll('.pc-navbar__burger'));
    }
    function setBurgers(open) {
        burgers().forEach(function (b) {
            b.classList.toggle('active', open);
            b.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
    }

    function isDrawerMode() {
        return isMobile() || document.body.classList.contains('sidebar-overlay');
    }
    function isOpen() {
        return document.body.classList.contains('sidebar-visible');
    }

    function open() {
        var side = sidebar();
        if (!side || !pc.overlay) return;
        if (pc.overlay.isOpen(side)) return;
        var bs = burgers();
        document.body.classList.add('sidebar-visible');
        setBurgers(true);
        pc.overlay.open(side, {
            lockScroll: true,
            trigger: bs[0] || null,
            inside: bs,
            onClose: function () {
                document.body.classList.remove('sidebar-visible');
                setBurgers(false);
                if (pc.events) pc.events.emit('sidebar:drawer', { open: false });
            }
        });
        if (pc.events) pc.events.emit('sidebar:drawer', { open: true });
    }

    function close() {
        var side = sidebar();
        if (side && pc.overlay && pc.overlay.close(side)) return;
        // Not opened through the drawer (e.g. server-rendered open) — just drop the state.
        if (isOpen()) {
            document.body.classList.remove('sidebar-visible');
            setBurgers(false);
        }
    }

    function toggle() {
        if (isOpen()) close(); else open();
    }

    // Crossing the mobile line closes the drawer. Only real crossings —
    // the soft keyboard resizes the viewport when an input inside the drawer
    // gets focus, and that must not slam it shut. mobile ↔ tablet is the
    // drawer line; tablet ↔ desktop changes nothing for the drawer.
    var wasMobile = isMobile();
    pc.events.on('viewport:breakpoint', function () {
        var now = isMobile();
        if (now === wasMobile) return;
        wasMobile = now;
        if (isOpen()) close();
    });

    pc.components.sidebarDrawer = {
        open: open,
        close: close,
        toggle: toggle,
        isOpen: isOpen,
        isDrawerMode: isDrawerMode
    };
})();
