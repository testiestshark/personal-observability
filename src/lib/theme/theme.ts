/**
 * The theme a reader chose with the switch. Without a choice the page follows the
 * device's light or dark preference. The choice is kept in the browser, never on the
 * server: public pages are cached for everyone, so they cannot differ by reader.
 */
export type Theme = "light" | "dark";

/** Where the browser keeps the choice. */
export const THEME_KEY = "theme";

/** A stored value as a theme, or undefined when it is not one. */
export function storedTheme(value: string | null | undefined): Theme | undefined {
  return value === "light" || value === "dark" ? value : undefined;
}

/** The theme the switch changes to: the one the reader is not looking at. */
export function otherTheme(chosen: Theme | undefined, devicePrefersDark: boolean): Theme {
  const showing = chosen ?? (devicePrefersDark ? "dark" : "light");
  return showing === "dark" ? "light" : "dark";
}

/**
 * Run in the document's head, before anything is drawn, so a chosen theme never
 * flashes the other one first. It sets `data-theme` on the root element, which
 * styles.css reads. Storage can be blocked; the page then follows the device.
 */
export const APPLY_STORED_THEME = `try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
