import { ArrowRight, Eye, GraduationCap, Settings, Users } from "lucide-react";
import type { UserRole } from "@/lib/types";
import styles from "./public-entry.module.css";

export type OnboardingRole = UserRole;

const roles = [
  { role: "participant", label: "参加者として参加", detail: "招待コードやチームのURLから参加します。", icon: Users },
  { role: "mentor", label: "メンターとして参加", detail: "得意分野を登録して、参加者をサポートします。", icon: GraduationCap },
  { role: "admin", label: "イベントを主催", detail: "新しいイベントを作成し、チームを招待します。", icon: Settings },
  { role: "judge", label: "審査員として参加", detail: "招待コードから、各チームの開発状況を確認します。", icon: Eye }
] as const;

export function EntryRolePicker({ onSelect, includeOrganizer }: {
  onSelect: (role: OnboardingRole) => void;
  includeOrganizer: boolean;
}) {
  return (
    <div>
      {roles.filter(({ role }) => includeOrganizer || role !== "admin").map(({ role, label, detail, icon: Icon }) => (
        <button key={role} type="button" onClick={() => onSelect(role)} className={styles.roleChoice}>
          <Icon size={22} aria-hidden="true" />
          <span><strong>{label}</strong><span>{detail}</span></span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
