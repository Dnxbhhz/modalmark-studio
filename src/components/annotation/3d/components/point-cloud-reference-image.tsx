type PointCloudReferenceImageProps = {
  imageName: string
  imageSrc: string
}

/** 当前点云帧的相机参考图；完整展示画面，避免裁剪影响标注对照。 */
export function PointCloudReferenceImage({
  imageName,
  imageSrc,
}: PointCloudReferenceImageProps) {
  return (
    <section className="flex h-40 shrink-0 flex-col border-t border-primary/40 bg-[#08111f]">
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-primary/20 px-3">
        <span className="text-xs font-medium text-slate-200">参考照片</span>
        <span
          className="min-w-0 truncate text-[0.6875rem] text-slate-400"
          title={imageName}
        >
          {imageName}
        </span>
      </div>
      <div className="min-h-0 flex-1 p-2">
        <img
          src={imageSrc}
          alt={imageName}
          className="size-full object-contain"
          draggable={false}
        />
      </div>
    </section>
  )
}
