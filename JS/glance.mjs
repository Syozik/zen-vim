import { addCommand } from "./cmd_palette.mjs";
import { getUrl, state, triggeringPrincipal } from "./helpers.mjs";
import { displayHints } from "./hints.mjs";
import { addKeyListener } from "./keyboard.mjs";
import { exit } from "./sidebar.mjs";

const glanceState = { owner: null, tabIndex: null };

function getActiveGlance() {
    return gBrowser.selectedTab.hasAttribute("zen-glance-tab") ? gBrowser.selectedTab : null;
}

async function glance(query) {
    let url = getUrl(query);
    const tab = await gZenGlanceManager.openGlance({ url, triggeringPrincipal });
    tab.setAttribute("zv-should-remove-glance", true);
    state.focus = "glance";
}

async function dismissGlance() {
    const glancedTab = gBrowser.selectedTab;
    if (glancedTab.getAttribute("zv-should-remove-glance")) {
        gZenGlanceManager.closeGlance();
        return;
    }
    const prevMotionOverrideValue = gReduceMotionOverride;
    gReduceMotionOverride = true;
    try {
        await gZenGlanceManager.fullyOpenGlance();
    } finally {
        gReduceMotionOverride = prevMotionOverrideValue;
    }
    if (!glanceState.owner) return;
    const peekedPanel = glancedTab.linkedBrowser?.closest(".browserSidebarContainer");
    [...document.querySelectorAll("#tabbrowser-tabpanels > .deck-selected")]
        .filter((panel) => panel !== peekedPanel)
        .forEach((panel) => panel.classList.remove("deck-selected"));
    gBrowser.moveTabTo(glancedTab, { tabIndex: glanceState.tabIndex });
    gBrowser.selectedTab = glanceState.owner;
    glanceState.owner = null;
    glanceState.tabIndex = null;
}

export function setupGlance() {
    addKeyListener("glance", "*", () => {
        if (!getActiveGlance()) {
            exit();
            return true;
        }
    });

    addKeyListener(
        "glance",
        "ctrl-w escape",
        async () => {
            await dismissGlance();
            exit();
        },
        "Dismiss glance",
    );

    addKeyListener(
        "glance",
        "ctrl-w enter",
        async () => {
            state.glanceOwner = null;
            await gZenGlanceManager.fullyOpenGlance();
            exit();
        },
        "Fully open glance",
    );

    const preview = async () => {
        if (getActiveGlance()) {
            await dismissGlance();
        }
        if (state.currentTab === gBrowser.selectedTab) return;
        glanceState.owner = gBrowser.selectedTab;
        glanceState.tabIndex = state.currentTab.index;
        await gZenGlanceManager.openGlance({}, state.currentTab, glanceState.owner);
        exit("glance");
    };

    addKeyListener("sidebar", "space", preview, "Glance selected tab in the sidebar");
    addKeyListener("tab", "ctrl-w g", () => displayHints(glance), "Display hints to glance a link");
    addCommand("glance", {
        string: "Glance: preview a page",
        fn: glance,
        takesArgs: true,
        shortcut: "ctrl-w p",
    });
}
