import { useEffect, useRef } from "react";
import offlineDocument from "../../public/offline.html?raw";

export default function OfflineScreen() {
  const dialogRef = useRef(null);
  const contentRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const content = contentRef.current.shadowRoot || contentRef.current.attachShadow({ mode: "open" });
    const doc = new DOMParser().parseFromString(offlineDocument, "text/html");
    content.replaceChildren(doc.querySelector("style"), doc.querySelector("main"));
    const status = content.querySelector("#status");
    const initialStatus = status.textContent;
    function syncConnection() {
      if (!navigator.onLine && !dialog.open) {
        status.textContent = initialStatus;
        dialog.showModal();
      }
      if (navigator.onLine && dialog.open) dialog.close();
    }
    function retry() {
      syncConnection();
      if (!navigator.onLine) status.textContent = "Still offline. Check your Wi-Fi or mobile data.";
    }
    const button = content.querySelector("#retry");
    button.addEventListener("click", retry);
    window.addEventListener("offline", syncConnection);
    window.addEventListener("online", syncConnection);
    syncConnection();
    return () => {
      window.removeEventListener("offline", syncConnection);
      window.removeEventListener("online", syncConnection);
      button.removeEventListener("click", retry);
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog ref={dialogRef} aria-label="No internet connection" onCancel={event => event.preventDefault()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black p-0">
      <div ref={contentRef} />
    </dialog>
  );
}
