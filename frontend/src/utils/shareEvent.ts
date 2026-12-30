import { Platform, Share } from "react-native";

/**
 * Hands the text to the phone's own share sheet. "copied" when a browser has
 * none and it went to the clipboard, which the reader has to be told.
 */
export async function shareText(text: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (Platform.OS === "web" && typeof navigator.share !== "function") {
      await navigator.clipboard.writeText(text);
      return "copied";
    }
    await Share.share({ message: text });
    return "shared";
  } catch (e) {
    // Closing the sheet again is not a failure.
    return e instanceof Error && e.name === "AbortError" ? "shared" : "failed";
  }
}
