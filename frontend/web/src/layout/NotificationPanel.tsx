export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  readAt?: string;
  link?: string;
}
export function NotificationPanel({
  items,
  onReadAll,
  onSelect,
}: {
  items: NotificationItem[];
  onReadAll: () => void;
  onSelect: (item: NotificationItem) => void;
}) {
  return (
    <div className="notificationpanel">
      <header>
        <b>Notifications</b>
        <button onClick={onReadAll}>Mark all read</button>
      </header>
      {items.length ? (
        items.slice(0, 10).map((item) => (
          <button
            key={item.id}
            className={item.readAt ? "" : "unread"}
            onClick={() => onSelect(item)}
          >
            <b>{item.title}</b>
            <span>{item.body}</span>
            <small>{new Date(item.createdAt).toLocaleString()}</small>
          </button>
        ))
      ) : (
        <div className="empty">No notifications yet.</div>
      )}
    </div>
  );
}
