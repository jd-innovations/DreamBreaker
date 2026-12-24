import { Heart, MessageCircle } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Textarea } from "@/components/ui/textarea";
import { FEED, type FeedPost } from "@/lib/tour-data";
import { cn } from "@/lib/utils";

import { Section } from "./section";

const MAX_LENGTH = 280;

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
    >
      {initials(name)}
    </span>
  );
}

function Post({ post, liked, onLike }: { post: FeedPost; liked: boolean; onLike: () => void }) {
  return (
    <article className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-4 py-4">
      <Avatar name={post.author} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="truncate font-bold">{post.author}</span>
          <span className="text-sm text-muted-foreground">
            @{post.handle} · {post.time}
          </span>
        </div>
        <p className="mt-0.5 text-xs font-bold uppercase tracking-wider text-primary">{post.tag}</p>
        <p className="mt-1.5 whitespace-pre-wrap break-words">{post.body}</p>
        <div className="mt-2 flex gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            onClick={onLike}
            aria-pressed={liked}
            aria-label={liked ? "Unlike" : "Like"}
            className={cn(
              "-ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 font-semibold tabular-nums transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              liked && "text-destructive",
            )}
          >
            <Heart className={cn("size-4", liked && "fill-current")} aria-hidden="true" />
            {post.likes + (liked ? 1 : 0)}
          </button>
          <span className="inline-flex min-h-10 items-center gap-1.5 px-2 font-semibold tabular-nums">
            <MessageCircle className="size-4" aria-hidden="true" />
            {post.replies}
            <span className="sr-only">replies</span>
          </span>
        </div>
      </div>
    </article>
  );
}

export function Feed() {
  const [posts, setPosts] = useState<FeedPost[]>(FEED);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState("");
  const text = draft.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text) return;
    setPosts((current) => [
      {
        id: `new-${current.length + 1}`,
        author: "You",
        handle: "you",
        time: "now",
        tag: "Discussion",
        body: text,
        likes: 0,
        replies: 0,
      },
      ...current,
    ]);
    setDraft("");
  }

  return (
    <Section sample id="feed" eyebrow="Player talk" title="The feed">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-xl border-2 border-ink bg-card shadow-hard text-card-foreground md:mx-0">
        <form onSubmit={submit} className="border-b border-border p-4">
          <label htmlFor="feed-draft" className="sr-only">
            Write a post
          </label>
          <Textarea
            id="feed-draft"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={MAX_LENGTH}
            rows={3}
            placeholder="Share a result, start a debate, find a drilling partner…"
            className="resize-none text-base"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-sm tabular-nums text-muted-foreground">
              {draft.length}/{MAX_LENGTH}
            </span>
            <button
              type="submit"
              disabled={!text}
              className="inline-flex min-h-10 items-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Post
            </button>
          </div>
        </form>
        <div className="divide-y divide-border">
          {posts.map((post) => (
            <Post
              key={post.id}
              post={post}
              liked={liked[post.id] ?? false}
              onLike={() => setLiked((current) => ({ ...current, [post.id]: !current[post.id] }))}
            />
          ))}
        </div>
      </div>
    </Section>
  );
}
