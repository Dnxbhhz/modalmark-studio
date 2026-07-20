import type Konva from 'konva'
import type { RefObject } from 'react'
import { useState } from 'react'
import type {
  AnnotationContextMenuState,
  PointContextMenuState,
} from '../components/annotation-context-menus'
import {
  canDeletePolygonPoint,
  deletePolygonPoint,
  reversePolygonDirection,
  reversePolylineDirection,
  setPolygonStartPoint,
} from './use-polygon-tool'
import type { RectangleAnnotation } from '../types'

type UseAnnotationContextMenuOptions = {
  annotations: RectangleAnnotation[]
  containerRef: RefObject<HTMLDivElement | null>
  onDeleteAnnotation: (annotationId: string) => void
  onEditMaskAnnotation: (annotation: RectangleAnnotation) => void
  onSelectAnnotation: (annotationId: string) => void
  onUpdateAnnotation: (annotation: RectangleAnnotation) => void
  selectedAnnotationId: string
}

const hiddenAnnotationMenu: AnnotationContextMenuState = {
  annotationId: '',
  visible: false,
  x: 0,
  y: 0,
}

const hiddenPointMenu: PointContextMenuState = {
  annotationId: '',
  pointIndex: -1,
  visible: false,
  x: 0,
  y: 0,
}

function getMenuPosition(
  event: Konva.KonvaEventObject<PointerEvent>,
  containerRef: RefObject<HTMLDivElement | null>,
) {
  const containerRect = containerRef.current?.getBoundingClientRect()

  return {
    x: event.evt.clientX - (containerRect?.left ?? 0),
    y: event.evt.clientY - (containerRect?.top ?? 0),
  }
}

function isDirectedPath(
  annotation: RectangleAnnotation | undefined,
): annotation is RectangleAnnotation & { shapeType: 'polygon' | 'polyline' } {
  return (
    annotation?.shapeType === 'polygon' || annotation?.shapeType === 'polyline'
  )
}

/** 管理画布右键菜单状态和菜单动作，让主画布只负责把事件接进来。 */
export function useAnnotationContextMenu({
  annotations,
  containerRef,
  onDeleteAnnotation,
  onEditMaskAnnotation,
  onSelectAnnotation,
  onUpdateAnnotation,
  selectedAnnotationId,
}: UseAnnotationContextMenuOptions) {
  const [pointMenu, setPointMenu] =
    useState<PointContextMenuState>(hiddenPointMenu)
  const [annotationMenu, setAnnotationMenu] =
    useState<AnnotationContextMenuState>(hiddenAnnotationMenu)

  const pointAnnotation = annotations.find(
    (annotation) => annotation.id === pointMenu.annotationId,
  )
  const annotationContextAnnotation = annotations.find(
    (annotation) => annotation.id === annotationMenu.annotationId,
  )

  function closeAnnotationMenu() {
    setAnnotationMenu((menu) => ({ ...menu, visible: false }))
  }

  function closePointMenu() {
    setPointMenu((menu) => ({ ...menu, visible: false }))
  }

  function closeMenus() {
    closeAnnotationMenu()
    closePointMenu()
  }

  /** 标注菜单和顶点菜单互斥，避免两个右键菜单同时停留在画布上。 */
  function openAnnotationMenu(
    annotation: RectangleAnnotation,
    event: Konva.KonvaEventObject<PointerEvent>,
  ) {
    event.cancelBubble = true
    event.evt.preventDefault()
    setPointMenu((menu) => ({ ...menu, visible: false }))
    onSelectAnnotation(annotation.id)

    setAnnotationMenu({
      annotationId: annotation.id,
      visible: true,
      ...getMenuPosition(event, containerRef),
    })
  }

  function openPointMenu(
    annotation: RectangleAnnotation,
    pointIndex: number,
    event: Konva.KonvaEventObject<PointerEvent>,
  ) {
    event.cancelBubble = true
    event.evt.preventDefault()
    closeAnnotationMenu()
    onSelectAnnotation(annotation.id)

    setPointMenu({
      annotationId: annotation.id,
      pointIndex,
      visible: true,
      ...getMenuPosition(event, containerRef),
    })
  }

  function editMaskAnnotation() {
    if (annotationContextAnnotation?.shapeType !== 'mask') {
      closeAnnotationMenu()
      return
    }

    onEditMaskAnnotation(annotationContextAnnotation)
    closeAnnotationMenu()
  }

  function deleteContextAnnotation() {
    const annotationId = annotationMenu.annotationId
    if (!annotationId) return

    onDeleteAnnotation(annotationId)
    if (selectedAnnotationId === annotationId) {
      onSelectAnnotation('')
    }
    closeAnnotationMenu()
  }

  function reverseContextAnnotationDirection() {
    if (!isDirectedPath(annotationContextAnnotation)) {
      closeAnnotationMenu()
      return
    }

    onUpdateAnnotation({
      ...annotationContextAnnotation,
      points:
        annotationContextAnnotation.shapeType === 'polyline'
          ? reversePolylineDirection(annotationContextAnnotation.points)
          : reversePolygonDirection(annotationContextAnnotation.points),
    })
    closeAnnotationMenu()
  }

  function setPointAsStart() {
    if (!isDirectedPath(pointAnnotation) || pointMenu.pointIndex <= 0) {
      closePointMenu()
      return
    }

    onUpdateAnnotation({
      ...pointAnnotation,
      points: setPolygonStartPoint(pointAnnotation.points, pointMenu.pointIndex),
    })
    closePointMenu()
  }

  function deleteContextPoint() {
    if (!pointAnnotation || !canDeletePolygonPoint(pointAnnotation)) {
      closePointMenu()
      return
    }

    onUpdateAnnotation({
      ...pointAnnotation,
      points: deletePolygonPoint(pointAnnotation.points, pointMenu.pointIndex),
    })
    closePointMenu()
  }

  return {
    annotationContextAnnotation,
    annotationMenu,
    canDeletePoint: pointAnnotation
      ? canDeletePolygonPoint(pointAnnotation)
      : false,
    canEditMask: annotationContextAnnotation?.shapeType === 'mask',
    canReverseAnnotationDirection: isDirectedPath(annotationContextAnnotation),
    canSetPointAsStart:
      isDirectedPath(pointAnnotation) && pointMenu.pointIndex > 0,
    closeMenus,
    deleteContextAnnotation,
    deleteContextPoint,
    editMaskAnnotation,
    openAnnotationMenu,
    openPointMenu,
    pointMenu,
    reverseContextAnnotationDirection,
    setPointAsStart,
  }
}
