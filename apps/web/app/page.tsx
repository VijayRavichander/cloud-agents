"use client";

import { Button } from "@/components/ui/button";
import { useTRPC } from "@/server/trpc/client";
import { useMutation } from "@tanstack/react-query";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

const Page = () => {
  const trpc = useTRPC();
  const [prompt, setPrompt] = useState("");

  const ship = useMutation(
    trpc.ship.mutationOptions({
      onSuccess: () => {
        setPrompt("");
        toast("Shipping in progress");
      },
      onError: () => {
        toast("Failed to trigger agent");
      },
    })
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const value = prompt.trim();
    if (!value) {
      toast("Enter a prompt first");
      return;
    }

    ship.mutate({ prompt: value });
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-950 px-6">
      <form
        className="flex w-full max-w-2xl gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 shadow-2xl"
        onSubmit={handleSubmit}
      >
        <input
          className="h-11 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 text-sm text-white outline-none placeholder:text-white/40"
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Ask the Inngest agent to build something..."
          value={prompt}
        />
        <Button disabled={ship.isPending} type="submit">
          {ship.isPending ? "Triggering..." : "Run"}
        </Button>
      </form>
    </main>
  );
};

export default Page;
