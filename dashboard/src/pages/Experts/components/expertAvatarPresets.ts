/**
 * Bundled expert avatar presets.
 *
 * A preset is stored in the agent's ``icon_name`` column as ``preset-<slug>``
 * (lowercase + hyphen, which is what ``clean_avatar_icon`` accepts), so no new
 * database column is needed and the existing `icon_url` > `icon_name` render
 * order keeps working: an uploaded photo always wins, and deleting the photo
 * falls back to the chosen preset.
 *
 * The images are watercolour portraits shipped with the dashboard bundle.
 */
import astronaut from "../../../assets/expert-avatars/astronaut.png";
import chef from "../../../assets/expert-avatars/chef.png";
import developer from "../../../assets/expert-avatars/developer.png";
import doctor from "../../../assets/expert-avatars/doctor.png";
import engineer from "../../../assets/expert-avatars/engineer.png";
import firefighter from "../../../assets/expert-avatars/firefighter.png";
import lecturer from "../../../assets/expert-avatars/lecturer.png";
import mathTeacher from "../../../assets/expert-avatars/math-teacher.png";
import teacher from "../../../assets/expert-avatars/teacher.png";
import vet from "../../../assets/expert-avatars/vet.png";

export interface ExpertAvatarPreset {
  /** Stored value for ``icon_name``. */
  id: string;
  /** i18n key under the ``experts`` namespace. */
  labelKey: string;
  src: string;
}

export const EXPERT_AVATAR_PRESETS: ExpertAvatarPreset[] = [
  // First entry doubles as the default for a newly created expert.
  {
    id: "preset-developer",
    labelKey: "experts.avatarPresetDeveloper",
    src: developer,
  },
  {
    id: "preset-engineer",
    labelKey: "experts.avatarPresetEngineer",
    src: engineer,
  },
  {
    id: "preset-teacher",
    labelKey: "experts.avatarPresetTeacher",
    src: teacher,
  },
  {
    id: "preset-lecturer",
    labelKey: "experts.avatarPresetLecturer",
    src: lecturer,
  },
  {
    id: "preset-math-teacher",
    labelKey: "experts.avatarPresetMathTeacher",
    src: mathTeacher,
  },
  { id: "preset-doctor", labelKey: "experts.avatarPresetDoctor", src: doctor },
  { id: "preset-vet", labelKey: "experts.avatarPresetVet", src: vet },
  {
    id: "preset-firefighter",
    labelKey: "experts.avatarPresetFirefighter",
    src: firefighter,
  },
  { id: "preset-chef", labelKey: "experts.avatarPresetChef", src: chef },
  {
    id: "preset-astronaut",
    labelKey: "experts.avatarPresetAstronaut",
    src: astronaut,
  },
];

/** Avatar a freshly created expert starts with. */
export const DEFAULT_EXPERT_AVATAR_PRESET = "preset-developer";

const PRESET_BY_ID = new Map(
  EXPERT_AVATAR_PRESETS.map((item) => [item.id, item]),
);

/** Resolve a stored ``icon_name`` to a bundled preset, or null when it is a Lucide name. */
export function expertAvatarPreset(
  iconName?: string | null,
): ExpertAvatarPreset | null {
  const name = (iconName ?? "").trim();
  if (!name) return null;
  return PRESET_BY_ID.get(name) ?? null;
}

/**
 * True when the avatar is a portrait (uploaded photo or bundled preset) and must
 * therefore be drawn full-bleed, instead of a small Lucide glyph centred in the
 * coloured circle. Every ``ExpertIcon`` call site uses this to pick its size.
 */
export function hasExpertPortrait(
  iconUrl?: string | null,
  iconName?: string | null,
): boolean {
  return (
    Boolean((iconUrl ?? "").trim()) || expertAvatarPreset(iconName) !== null
  );
}
