import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";
import { useEffect, useRef, useState } from "react";

type CategoryPillProps = {
  categories: string[];
  selectedCategory: string;
  onSelect: (category: string) => void;
};

const TRANSLATE_AMOUNT = 200;

export function CategoryPills({ categories, selectedCategory, onSelect }: CategoryPillProps) {
  const [translate, setTranslate] = useState(0);
  const [isLeftVisible, setIsLeftVisible] = useState(false);
  const [isRightVisible, setIsRightVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current == null) return;

    const observer = new ResizeObserver((entries) => {
      const container = entries[0]?.target;
      if (container == null) return;

      setIsLeftVisible(translate > 0);
      setIsRightVisible(translate + container.clientWidth < container.scrollWidth);
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [categories, translate]);

  return (
    <div ref={containerRef} className="overflow-x-auto scrollbar-hidden relative">
      <div
        className="flex whitespace-nowrap gap-2.5 transition-transform w-[max-content]"
        style={{ transform: `translateX(-${translate}px)` }}
      >
        {categories.map((category) => (
          <Button
            key={category}
            onClick={() => onSelect(category)}
            variant={selectedCategory === category ? "dark" : "default"}
            className="py-1.5 px-3.5 rounded-lg text-sm whitespace-nowrap"
          >
            {category}
          </Button>
        ))}
      </div>

      {isLeftVisible && (
        <div className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 bg-gradient-to-r from-[#0f0f0f] from-60% to-transparent w-16 h-full items-center">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 p-1"
            onClick={() =>
              setTranslate((t) => {
                const next = t - TRANSLATE_AMOUNT;
                return next <= 0 ? 0 : next;
              })
            }
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>
        </div>
      )}

      {isRightVisible && (
        <div className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 bg-gradient-to-l from-[#0f0f0f] from-60% to-transparent w-16 h-full items-center justify-end">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 p-1"
            onClick={() =>
              setTranslate((t) => {
                if (containerRef.current == null) return t;
                const next = t + TRANSLATE_AMOUNT;
                const edge = containerRef.current.scrollWidth;
                const width = containerRef.current.clientWidth;
                if (next + width >= edge) return Math.max(0, edge - width);
                return next;
              })
            }
          >
            <ChevronRight className="w-5 h-5" />
          </Button>
        </div>
      )}
    </div>
  );
}
