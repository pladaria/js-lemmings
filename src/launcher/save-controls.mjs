export function bindSaveControls(controls, getGameId) {
    const input = controls.querySelector("[name=saveFile]");
    const message = controls.querySelector("#save-message");
    controls.querySelector("[name=exportSaves]").addEventListener("click", async () => {
        message.textContent = "";
        try {
            const id = getGameId();
            const { exportSaves } = await import("./save-files.mjs");
            const json = exportSaves(localStorage, id);
            if (!json) {
                message.textContent = "No saved games to export yet.";
                return;
            }
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
            link.download = id ? `${id}-saves.json` : "all-lemmings-backup.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        } catch (error) {
            console.error("Unable to export saved games", error);
            message.textContent = "Could not export saved games.";
        }
    });
    controls.querySelector("[name=importSaves]").addEventListener("click", () => {
        message.textContent = "";
        input.value = "";
        input.click();
    });
    input.addEventListener("change", async () => {
        const [file] = input.files;
        if (!file) return;
        try {
            const { importSaves } = await import("./save-files.mjs");
            importSaves(await file.text(), localStorage);
            window.location.reload();
        } catch (error) {
            console.error("Unable to import saved games", error);
            message.textContent =
                "Could not import saved games. Check the file and browser storage.";
        }
    });
}
