import {
  ArrowRight, Baby, BookOpen, BriefcaseBusiness, Check, CircleEllipsis, GraduationCap,
  HandHeart, Handshake, Heart, House, Shield, UserRound, UsersRound, Wrench,
  type LucideIcon,
} from "lucide-react";
import "./keep-recipient-choice.css";

const relationshipIcons: Record<string, LucideIcon> = {
  "Spouse / Partner": Heart,
  Parent: HandHeart,
  "In-Law": UsersRound,
  Child: Baby,
  Grandparent: HandHeart,
  Sibling: UsersRound,
  "Family Member": House,
  Friend: Handshake,
  "Family Friend": Heart,
  Coworker: BriefcaseBusiness,
  "Boss / Mentor": UserRound,
  Neighbor: House,
  "Teacher / Coach": GraduationCap,
  "Pastor / Faith Leader": BookOpen,
  "Service Provider": Wrench,
  "Military / Veteran": Shield,
  Myself: UserRound,
  "Someone else": CircleEllipsis,
};

export function KeepRecipientChoice({ relationship, selected, onClick }: {
  relationship: string;
  selected: boolean;
  onClick: () => void;
}) {
  const Icon = relationshipIcons[relationship] ?? UserRound;

  return (
    <button type="button" className="keep-recipient-choice" aria-pressed={selected} onClick={onClick}>
      <span className="keep-recipient-choice__top" aria-hidden="true">
        <Icon className="keep-recipient-choice__icon" strokeWidth={1.5} />
        <span className="keep-recipient-choice__indicator">
          {selected ? <Check strokeWidth={2.2} /> : <ArrowRight strokeWidth={1.5} />}
        </span>
      </span>
      <span className="keep-recipient-choice__label">{relationship}</span>
    </button>
  );
}
