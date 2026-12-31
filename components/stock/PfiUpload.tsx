"use client";
import { useState } from "react";

/** Posts a PFI PDF to /api/pfi. Reading takes up to a minute, so the button says so while it waits. */
export default function PfiUpload() {
  const [busy, setBusy] = useState(false);
  return (
    <form action="/stock/api/pfi" method="post" encType="multipart/form-data" className="form" onSubmit={() => setBusy(true)}>
      <label style={{ flex: "1 1 320px" }}>
        PFI as a PDF
        {/* Not disabled while busy: a disabled input is left out of the upload. */}
        <input type="file" name="file" accept="application/pdf,.pdf" required />
      </label>
      <button type="submit" disabled={busy}>{busy ? "Reading the PDF… up to a minute" : "Read PFI"}</button>
    </form>
  );
}
