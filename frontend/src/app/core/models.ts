export interface RoundInfo {
  slug: string;
  title: string;
  budget: string;
  eventDate: string;
  organizerName: string;
  drawn: boolean;
}

export interface PublicParticipant {
  id: string;
  name: string;
  hasPin: boolean;
}

export interface PublicRound extends RoundInfo {
  participants: PublicParticipant[];
}

export interface CreatedRound {
  slug: string;
  adminToken: string;
}

export interface AdminParticipant extends PublicParticipant {
  hasWishes: boolean;
  hasNogos: boolean;
}

export interface Exclusion {
  id: number;
  giverId: string;
  recipientId: string;
  mutual: boolean;
}

export interface AdminView {
  round: RoundInfo & { drawnAt: string | null };
  participants: AdminParticipant[];
  exclusions: Exclusion[];
  solvable: boolean;
  minParticipants: number;
  maxParticipants: number;
}

export interface Message {
  id: number;
  mine: boolean;
  body: string;
  createdAt: string;
}

export interface MyDraw {
  round: RoundInfo;
  me: { id: string; name: string; hasPin: boolean };
  recipient: { name: string; wishes: string; nogos: string } | null;
  toRecipient: Message[];
  fromGiver: Message[];
}

export type MessageChannel = 'recipient' | 'giver';
