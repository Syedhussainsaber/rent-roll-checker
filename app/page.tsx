import RentRollChecker from "@/components/RentRollChecker";

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <p className="text-sm font-semibold tracking-wide text-teal uppercase">Rent Roll Checker</p>
      <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">
        Find the problems in a rent roll before they reach the model.
      </h1>
      <p className="mt-3 max-w-3xl text-ink-soft">
        Checks every line for an expired lease, a lease ending within 90 days, rent that doesn&apos;t match rate × area, a missing deposit and a unit
        listed twice. Each flag says why. Approve or hold each one, then export the results.
      </p>
      <RentRollChecker />
    </main>
  );
}
