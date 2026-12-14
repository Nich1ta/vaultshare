/*
 * While an upload, copy or download is running, asks the browser to confirm
 * before the page is closed or reloaded, so the work isn't cut off halfway.
 */
import { useEffect } from "react";

export default function useLeaveWarning(active) {
  useEffect(() => {
    if (!active) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}
