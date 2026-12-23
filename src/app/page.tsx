import Image from "next/image";
import { Button } from "@/components/ui/button";

// Placeholder home page for step 1. Real pages (login, bills, customers…) come in later steps.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 p-8 text-center">
      <Image src="/logo.png" alt="Project Astitva" width={240} height={92} priority />
      <h1 className="text-2xl font-semibold">Project Astitva – GST Billing</h1>
      <p className="text-muted-foreground">
        Project setup is done. Login and billing screens come in the next steps.
      </p>
      <Button disabled>Coming soon</Button>
    </main>
  );
}
