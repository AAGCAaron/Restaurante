const SkeletonProductPreview = () => {
  return (
    // Mismo recorte y misma tarjeta que ProductPreview: al cargar, el hueco
    // tiene exactamente la forma de lo que va a llegar y la rejilla no salta.
    <div className="animate-pulse overflow-hidden rounded-xl border-2 border-pollos-carbon/10 bg-white shadow-carta">
      <div className="aspect-[4/3] w-full bg-pollos-masa" />
      <div className="flex flex-col gap-2 p-3 xsmall:p-4">
        <div className="h-3.5 w-4/5 rounded bg-pollos-masa" />
        <div className="h-3 w-full rounded bg-pollos-masa/70" />
        <div className="h-3 w-2/3 rounded bg-pollos-masa/70" />
        <div className="mt-2 h-4 w-1/3 rounded bg-pollos-masa" />
      </div>
    </div>
  )
}

export default SkeletonProductPreview
