import { Tag } from "primereact/tag";

interface StatusUser {
  isActive: boolean;
  deletedAt: Date | null;
  lockedUntil: Date | null;
  mustChangePassword: boolean;
}

export function isLocked(user: StatusUser, now = new Date()): boolean {
  return !!user.lockedUntil && user.lockedUntil > now;
}

export function UserStatusBadges({ user }: { user: StatusUser }) {
  if (user.deletedAt) return <Tag value="Deleted" severity="danger" rounded />;
  return (
    <div className="flex flex-wrap gap-1.5">
      {user.isActive ? <Tag value="Active" severity="success" rounded /> : <Tag value="Disabled" severity="danger" rounded />}
      {isLocked(user) && <Tag value="Locked" severity="danger" rounded />}
      {user.mustChangePassword && <Tag value="Must change password" severity="warning" rounded />}
    </div>
  );
}
