import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";

function chooser(): HTMLInputElement {
  return document.querySelector('input[type="file"]') as HTMLInputElement;
}

function sized(name: string, type: string, bytes: number): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: bytes });
  return file;
}

afterEach(() => vi.unstubAllGlobals());

describe("upload errors", () => {
  it("says a photo is too big, with its size and the limit, beside the file picker", async () => {
    render(<App />);
    await userEvent.setup().upload(chooser(), sized("road.jpg", "image/jpeg", 62_400_000));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("This photo is too big (62.4 MB). Photo limit: 50 MB.");
    expect(alert.closest(".upload-panel")).not.toBeNull();
  });

  it("says an unsupported format can't be used as soon as it is chosen", () => {
    render(<App />);
    fireEvent.change(chooser(), {
      target: { files: [sized("IMG_2041.HEIC", "image/heic", 2_000_000)] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/HEIC photos need to be saved as JPEG/);
  });

  it("tells the user a photo over 5 MB will be resized", async () => {
    render(<App />);
    await userEvent.setup().upload(chooser(), sized("road.jpg", "image/jpeg", 8_200_000));
    expect(screen.getByText(/8\.2 MB.*resized automatically/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains beside the picker when a large photo can't be opened, and uploads nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("decode"))));
    const user = userEvent.setup();
    render(<App />);
    await user.upload(chooser(), sized("road.jpg", "image/jpeg", 8_200_000));
    await user.type(screen.getByLabelText("Capture date and time"), "2026-11-10T14:30");
    await user.type(screen.getByLabelText("Latitude"), "33.8823");
    await user.type(screen.getByLabelText("Longitude"), "-117.8851");
    await user.click(screen.getByRole("button", { name: "Submit for analysis" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/couldn't open that photo \(8\.2 MB\)/);
    expect(alert.closest(".upload-panel")).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
