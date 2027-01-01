import { Empty, LinkButton, useTitle } from "@/components/ui";

export function NotFoundPage() {
  useTitle("Not here");
  return (
    <Empty icon="prints" title="There's nothing at this address" action={<LinkButton to="/">Go to your events</LinkButton>}>
      The link may be old, or a letter went missing.
    </Empty>
  );
}
