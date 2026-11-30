import type { IconName } from "../components/Icon.tsx";

/**
 * The five stages every upload goes through. Shared by the public home page
 * and the signed-in Overview so both tell the same story.
 */
export const PIPELINE: ReadonlyArray<{ icon: IconName; title: string; text: string }> = [
  { icon: "camera", title: "Capture", text: "Dashcam video or photos from a routine drive" },
  { icon: "scan", title: "Detect", text: "Computer vision finds potholes and cracks, frame by frame" },
  { icon: "pin", title: "Geolocate", text: "GPS from the footage places each finding on the road" },
  { icon: "layers", title: "Group", text: "Repeat sightings merge into one issue per defect" },
  { icon: "shield", title: "Review", text: "A person confirms each issue before it becomes work" },
];
