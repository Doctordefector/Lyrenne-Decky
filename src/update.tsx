import { ButtonItem, PanelSection, PanelSectionRow } from "@decky/ui";
import { callable, fetchNoCors } from "@decky/api";
import { useEffect, useState } from "react";

declare const DeckyBackend: { call: (route: string, ...args: unknown[]) => Promise<unknown> };

const LATEST = "https://api.github.com/repos/Doctordefector/Lyrenne-Decky/releases/latest";
const CHECK_EVERY = 6 * 3600_000;
const DECKY_UPDATE = 2; // Decky's PluginInstallType.UPDATE

const installedVersion = callable<[], string>("version");
const installComplete = callable<[], boolean>("complete");

interface Update { version: string; url: string; hash: string }

const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

/** The release newer than this plugin (or the same one, to repair a half-finished install), or null. Throws when GitHub cannot be asked. */
async function findUpdate(version: string, complete: boolean): Promise<Update | null> {
  const res = await fetchNoCors(LATEST);
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const release = await res.json();
  const latest = String(release.tag_name).replace(/^v/, "");
  if (!newer(latest, version) && (complete || latest !== version)) return null;
  const zip = release.assets.find((a: any) => a.name === "Lyrenne.zip");
  const hash = /^sha256:([0-9a-f]{64})$/.exec(zip?.digest ?? "")?.[1];
  // Decky skips its check when the hash is empty, so never offer a file without one.
  if (!hash) throw new Error("the release has no verified file");
  return { version: latest, url: zip.browser_download_url, hash };
}

let version = "";
let complete = true;
let checkedAt = 0;
let found: Update | null = null;

export function UpdatePanel() {
  const [update, setUpdate] = useState(found);
  const [note, setNote] = useState("");
  const [, redraw] = useState(0); // version and complete live outside React

  const check = async (asked: boolean) => {
    if (asked) setNote("Checking...");
    try {
      version = version || (await installedVersion());
      complete = await installComplete();
      redraw(-1);
      found = await findUpdate(version, complete);
      checkedAt = Date.now();
      setUpdate(found);
      redraw(checkedAt);
      setNote(asked && !found ? "You have the newest version." : "");
    } catch (e) {
      if (asked) setNote(`Could not check: ${e instanceof Error ? e.message : e}`);
    }
  };
  useEffect(() => { if (Date.now() - checkedAt > CHECK_EVERY) check(false); }, []);

  // Decky's own installer: it asks first, checks the hash, and shows the progress.
  const install = (u: Update) =>
    DeckyBackend.call("utilities/install_plugin", u.url, "Lyrenne", u.version, u.hash, DECKY_UPDATE)
      .catch((e) => setNote(`Could not start the update: ${e?.message ?? e}`));

  return (
    <PanelSection title={!update ? "Version" : complete ? "Update available" : "Install not finished"}>
      <PanelSectionRow>
        {update ? (
          <ButtonItem
            layout="below"
            description={note || `${complete ? `You have ${version}.` : "The last install did not finish downloading Lyrenne."} About 100 MB; music stops while it installs. Your sign-in and downloads stay.`}
            onClick={() => install(update)}
          >{complete ? "Update to" : "Finish installing"} {update.version}</ButtonItem>
        ) : (
          <ButtonItem layout="below" description={note || `Lyrenne for Decky ${version}`} onClick={() => check(true)}>
            Check for updates
          </ButtonItem>
        )}
      </PanelSectionRow>
    </PanelSection>
  );
}
