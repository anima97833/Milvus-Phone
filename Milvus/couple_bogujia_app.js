/**
 * Milvus/couple_bogujia_app.js
 * 情侣空间 ·「东汉博古展示架」独立全屏 UI 与入口卡模块（Phase 3）
 * 暴露：
 * - window.CoupleBogujiaEntryCard：情侣空间首页轻量入口卡（零 Emoji，简约手绘博古架 SVG）
 * - window.CoupleBogujiaPage：全屏博古架展示、选物上架、抽屉秘藏、雅玩鉴赏卡与外观调节台
 */
(function (global) {
  "use strict";

  var React = global.React;
  var h = React ? React.createElement : null;

  function formatDateShort(ts) {
    if (!ts) return "";
    try {
      var d = new Date(Number(ts));
      if (isNaN(d.getTime())) return "";
      var y = d.getFullYear();
      var m = String(d.getMonth() + 1).padStart(2, "0");
      var day = String(d.getDate()).padStart(2, "0");
      return y + "." + m + "." + day;
    } catch (_) {
      return "";
    }
  }

  function getDirectionLabel(direction, charName) {
    var name = charName || "TA";
    if (direction === "to_char") return "我亲手赠予" + name;
    if (direction === "to_user") return name + "亲手赠予我";
    return "东汉工坊共创珍藏";
  }

  // ==================== 1. 情侣空间首页入口卡（轻量挂点） ====================

  function CoupleBogujiaEntryCard(props) {
    if (!h) return null;
    var Icons = global.CoupleBogujiaIcons || {};
    var charName = (props.taCharacter && props.taCharacter.name) || "TA";
    return h(
      "div",
      {
        className: "active-press",
        onClick: props.onOpen,
        style: {
          marginTop: "14px",
          padding: "13px 16px",
          borderRadius: "18px",
          background: "linear-gradient(135deg, rgba(251,245,235,0.92) 0%, rgba(242,231,213,0.88) 100%)",
          border: "1px solid rgba(168, 128, 86, 0.32)",
          boxShadow: "0 4px 14px rgba(105, 74, 48, 0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          cursor: "pointer"
        }
      },
      [
        h("div", { key: "left", style: { display: "flex", alignItems: "center", gap: "12px", minWidth: 0 } }, [
          h("div", {
            key: "ico",
            style: {
              width: "40px",
              height: "40px",
              borderRadius: "12px",
              background: "rgba(58, 39, 34, 0.08)",
              border: "1px solid rgba(156, 120, 82, 0.28)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            }
          }, Icons.BogujiaTileIcon ? h(Icons.BogujiaTileIcon, { size: 22, color: "#5c3928" }) : null),
          h("div", { key: "txt", style: { minWidth: 0 } }, [
            h("div", {
              key: "t1",
              style: {
                fontSize: "13.5px",
                fontWeight: "600",
                color: "#3f291e",
                fontFamily: "'Noto Serif SC', serif",
                letterSpacing: "0.8px"
              }
            }, "东汉博古展示架"),
            h("div", {
              key: "t2",
              style: {
                fontSize: "11px",
                color: "#7d6451",
                marginTop: "2px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }
            }, "陈列与" + charName + "在东汉工坊互赠共创的雅玩手作")
          ])
        ]),
        h("div", {
          key: "right",
          style: {
            display: "flex",
            alignItems: "center",
            gap: "3px",
            fontSize: "11.5px",
            color: "#8c613d",
            fontWeight: "600",
            flexShrink: 0
          }
        }, [
          h("span", { key: "lb" }, "入阁"),
          Icons.ChevronRightIcon ? h(Icons.ChevronRightIcon, { size: 14, color: "#8c613d" }) : null
        ])
      ]
    );
  }

  // ==================== 2. 博古展示架主页面组件 ====================

  function CoupleBogujiaPage(props) {
    if (!h) return null;
    var Engine = global.CoupleBogujiaEngine;
    var Icons = global.CoupleBogujiaIcons || {};
    var BogujiaSVG = global.CoupleBogujiaSVG;
    var taCharacter = props.taCharacter || null;
    var charName = (taCharacter && taCharacter.name) || "名士";

    var _useState = React.useState;
    var _useEffect = React.useEffect;
    var _useMemo = React.useMemo;

    var _st = _useState(null);
    var shelfState = _st[0], setShelfState = _st[1];

    var _col = _useState({ partnerItems: [], unassignedItems: [], otherCharItems: [], allItems: [] });
    var collection = _col[0], setCollection = _col[1];

    var _loading = _useState(true);
    var loading = _loading[0], setLoading = _loading[1];

    var _dirFilter = _useState("all");
    var directionFilter = _dirFilter[0], setDirectionFilter = _dirFilter[1];

    var _guides = _useState(true);
    var showEmptyGuides = _guides[0], setShowEmptyGuides = _guides[1];

    var _drawers = _useState({});
    var openDrawers = _drawers[0], setOpenDrawers = _drawers[1];

    var _moving = _useState(null);
    var movingFromSlotId = _moving[0], setMovingFromSlotId = _moving[1];

    var _picker = _useState({ open: false, slotId: null });
    var pickerModal = _picker[0], setPickerModal = _picker[1];

    var _pickerTab = _useState("all");
    var pickerWorkshopTab = _pickerTab[0], setPickerWorkshopTab = _pickerTab[1];

    var _pickerScope = _useState("partner");
    var pickerScope = _pickerScope[0], setPickerScope = _pickerScope[1];

    var _inspect = _useState(null); // { slotId, item }
    var inspectModal = _inspect[0], setInspectModal = _inspect[1];

    var _appear = _useState(false);
    var showAppearPanel = _appear[0], setShowAppearPanel = _appear[1];

    var _toast = _useState("");
    var toastMsg = _toast[0], setToastMsg = _toast[1];

    // 拉近视野查看：缩放与平移状态（1.0x ~ 3.2x，支持滚轮 / 双指捏合 / 拖拽平移 / 双击缩放）
    var _vp = _useState({ scale: 1, x: 0, y: 0 });
    var viewport = _vp[0], setViewport = _vp[1];
    var dragRef = React.useRef({
      active: false,
      moved: false,
      startX: 0,
      startY: 0,
      originX: 0,
      originY: 0,
      pointers: new Map(),
      pinchStartDist: 0,
      pinchStartScale: 1
    });

    function clampViewport(nextScale, nx, ny) {
      var s = Math.max(1, Math.min(3.2, Number(nextScale) || 1));
      if (s <= 1.01) return { scale: 1, x: 0, y: 0 };
      var maxPanX = 240 * (s - 1);
      var maxPanY = 380 * (s - 1);
      return {
        scale: +s.toFixed(3),
        x: Math.max(-maxPanX, Math.min(maxPanX, nx)),
        y: Math.max(-maxPanY, Math.min(maxPanY, ny))
      };
    }

    function zoomByStep(delta) {
      setViewport(function (prev) {
        return clampViewport(prev.scale + delta, prev.x, prev.y);
      });
    }

    function resetViewport() {
      setViewport({ scale: 1, x: 0, y: 0 });
    }

    function handleStageWheel(ev) {
      if (pickerModal.open || inspectModal || showAppearPanel) return;
      ev.preventDefault();
      var step = ev.deltaY < 0 ? 0.22 : -0.22;
      setViewport(function (prev) {
        return clampViewport(prev.scale + step, prev.x, prev.y);
      });
    }

    function handleStagePointerDown(ev) {
      var d = dragRef.current;
      d.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (d.pointers.size === 2) {
        var pts = Array.from(d.pointers.values());
        d.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        d.pinchStartScale = viewport.scale;
        d.active = false;
        d.moved = true;
      } else if (d.pointers.size === 1) {
        d.active = true;
        d.moved = false;
        d.startX = ev.clientX;
        d.startY = ev.clientY;
        d.originX = viewport.x;
        d.originY = viewport.y;
      }
    }

    function handleStagePointerMove(ev) {
      var d = dragRef.current;
      if (!d.pointers.has(ev.pointerId)) return;
      d.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (d.pointers.size === 2) {
        var pts = Array.from(d.pointers.values());
        var curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        var ratio = curDist / Math.max(1, d.pinchStartDist);
        d.moved = true;
        setViewport(function (prev) {
          return clampViewport(d.pinchStartScale * ratio, prev.x, prev.y);
        });
        return;
      }

      if (d.active && viewport.scale > 1.01) {
        var dx = ev.clientX - d.startX;
        var dy = ev.clientY - d.startY;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
          d.moved = true;
          setViewport(function (prev) {
            return clampViewport(prev.scale, d.originX + dx, d.originY + dy);
          });
        }
      }
    }

    function handleStagePointerUp(ev) {
      var d = dragRef.current;
      d.pointers.delete(ev.pointerId);
      if (d.pointers.size < 2) {
        d.active = false;
      }
      if (d.moved) {
        setTimeout(function () { d.moved = false; }, 60);
      }
    }

    function handleStageDoubleClick() {
      setViewport(function (prev) {
        return prev.scale > 1.25 ? { scale: 1, x: 0, y: 0 } : clampViewport(2.1, 0, 0);
      });
    }

    function showToast(msg) {
      setToastMsg(msg);
      setTimeout(function () {
        setToastMsg(function (prev) { return prev === msg ? "" : prev; });
      }, 2200);
    }

    // 初始化加载布局与东汉工坊藏品（并自动将旧版长图槽位升级为透明器物直摆抠图）
    _useEffect(function () {
      var cancelled = false;
      (async function () {
        if (!Engine) {
          setLoading(false);
          return;
        }
        setLoading(true);
        try {
          var res = await Promise.all([
            Engine.loadShelfState(taCharacter),
            Engine.collectHanWorkshopItems(taCharacter)
          ]);
          if (cancelled) return;
          var loadedState = res[0];
          var loadedCol = res[1];
          var liveMap = {};
          (loadedCol.allItems || []).forEach(function (it) {
            if (it && it.uid) liveMap[it.uid] = it;
          });
          if (typeof Engine.upgradeShelfSnapshotsIfNeeded === "function") {
            var up = await Engine.upgradeShelfSnapshotsIfNeeded(loadedState, liveMap);
            if (!cancelled && up && up.upgraded) {
              loadedState = up.state;
              Engine.saveShelfState(loadedState).catch(function () {});
            }
          }
          if (cancelled) return;
          setShelfState(loadedState);
          setCollection(loadedCol);
        } catch (_) {
          if (!cancelled) {
            setShelfState(null);
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return function () { cancelled = true; };
    }, [taCharacter && taCharacter.id, taCharacter && taCharacter.name]);

    var liveItemsByUid = _useMemo(function () {
      var map = {};
      (collection.allItems || []).forEach(function (it) {
        if (it && it.uid) map[it.uid] = it;
      });
      return map;
    }, [collection]);

    var placedUidSet = _useMemo(function () {
      return Engine && shelfState ? Engine.getAllPlacedUids(shelfState) : new Set();
    }, [shelfState]);

    var activeRackIndex = shelfState ? Math.max(0, Math.min((shelfState.racks || []).length - 1, shelfState.activeRackIndex || 0)) : 0;
    var activeRack = shelfState && shelfState.racks ? shelfState.racks[activeRackIndex] : null;
    var rackSlots = (activeRack && activeRack.slots) || {};
    var placedCountOnRack = Object.keys(rackSlots).length;

    var unplacedPartnerCount = _useMemo(function () {
      return (collection.partnerItems || []).filter(function (it) { return !placedUidSet.has(it.uid); }).length;
    }, [collection.partnerItems, placedUidSet]);

    var bgThemes = (Engine && Engine.BG_THEMES) || {};
    var curBg = bgThemes[shelfState && shelfState.bgTheme] || bgThemes.xuan || {
      background: "#f4ecde",
      textColor: "#3b2c23",
      mutedColor: "#7a6655",
      panelBg: "rgba(251, 246, 236, 0.94)",
      panelBorder: "rgba(156, 120, 82, 0.28)"
    };
    var isDarkBg = shelfState && shelfState.bgTheme === "dark";

    async function commitState(nextState, toastText) {
      setShelfState(nextState);
      if (Engine) await Engine.saveShelfState(nextState);
      if (toastText) showToast(toastText);
    }

    function findFirstEmptySlotId() {
      if (!Engine) return "slot_center";
      for (var i = 0; i < Engine.BOGUJIA_SLOTS.length; i++) {
        var sid = Engine.BOGUJIA_SLOTS[i].id;
        if (!rackSlots[sid]) return sid;
      }
      return null;
    }

    // 展位点击分发（平移拖拽后自动防误触）
    async function handleSlotClick(slotId, displayItem) {
      if (dragRef.current && dragRef.current.moved) return;
      if (!shelfState || !Engine) return;
      // 若处于换位模式
      if (movingFromSlotId) {
        if (movingFromSlotId === slotId) {
          setMovingFromSlotId(null);
          return;
        }
        var swapped = Engine.swapSlots(shelfState, activeRackIndex, movingFromSlotId, slotId);
        setMovingFromSlotId(null);
        await commitState(swapped, "已移位陈设");
        return;
      }
      if (!displayItem) {
        setPickerModal({ open: true, slotId: slotId });
      } else {
        setInspectModal({ slotId: slotId, item: displayItem });
      }
    }

    function handleToggleDrawer(drawerId) {
      setOpenDrawers(function (prev) {
        var next = { ...prev };
        next[drawerId] = !prev[drawerId];
        return next;
      });
    }

    function handleOpenPickerFromDrawer() {
      var targetSlot = findFirstEmptySlotId();
      setPickerModal({ open: true, slotId: targetSlot });
    }

    async function handlePickItem(item) {
      if (!shelfState || !Engine) return;
      var targetSlotId = pickerModal.slotId || findFirstEmptySlotId();
      if (!targetSlotId) {
        showToast("当前博古架已满，可添置新架继续陈列");
        return;
      }
      var next = await Engine.placeItemInSlot(shelfState, activeRackIndex, targetSlotId, item);
      setPickerModal({ open: false, slotId: null });
      setOpenDrawers({});
      await commitState(next, "已上架「" + item.title + "」");
    }

    async function handleAutoArrange() {
      if (!shelfState || !Engine) return;
      var candidates = (collection.partnerItems || []).concat(collection.unassignedItems || []);
      var res = await Engine.autoArrangeRack(shelfState, activeRackIndex, candidates);
      if (res.placedCount > 0) {
        await commitState(res.state, "已智能布展 " + res.placedCount + " 件东汉手作");
      } else if (placedCountOnRack >= 9) {
        showToast("当前架位已陈设完满");
      } else {
        showToast("暂无未上架的东汉工坊手作，可先去工坊制作");
      }
    }

    async function handleRemoveFromInspect() {
      if (!inspectModal || !shelfState || !Engine) return;
      var next = Engine.removeItemFromSlot(shelfState, activeRackIndex, inspectModal.slotId);
      setInspectModal(null);
      await commitState(next, "已收归抽屉");
    }

    async function handleChangeFrameShape(shapeId) {
      if (!inspectModal || !shelfState || !Engine) return;
      var next = Engine.updateSlotFrameShape(shelfState, activeRackIndex, inspectModal.slotId, shapeId);
      setInspectModal({
        slotId: inspectModal.slotId,
        item: { ...inspectModal.item, frameShape: shapeId }
      });
      await commitState(next);
    }

    async function handleSwitchRack(delta) {
      if (!shelfState || !shelfState.racks || shelfState.racks.length <= 1) return;
      var nextIdx = (activeRackIndex + delta + shelfState.racks.length) % shelfState.racks.length;
      setMovingFromSlotId(null);
      setOpenDrawers({});
      await commitState({ ...shelfState, activeRackIndex: nextIdx });
    }

    async function handleAddRack() {
      if (!shelfState || !Engine) return;
      if ((shelfState.racks || []).length >= 10) {
        showToast("最多可添置 10 座博古架");
        return;
      }
      var next = Engine.addNewRack(shelfState);
      setMovingFromSlotId(null);
      setOpenDrawers({});
      var added = next.racks[next.racks.length - 1];
      await commitState(next, "已添置「" + (added ? added.rackName : "新架") + "」");
    }

    // 选物面板候选列表
    var pickerList = _useMemo(function () {
      var base = [];
      if (pickerScope === "partner") {
        base = collection.partnerItems || [];
      } else if (pickerScope === "unassigned") {
        base = collection.unassignedItems || [];
      } else {
        base = collection.allItems || [];
      }
      return base.filter(function (it) {
        if (pickerWorkshopTab !== "all" && it.workshop !== pickerWorkshopTab) return false;
        if (directionFilter === "to_char" && it.direction !== "to_char") return false;
        if (directionFilter === "to_user" && it.direction !== "to_user") return false;
        return true;
      });
    }, [collection, pickerScope, pickerWorkshopTab, directionFilter]);

    var btnStyle = {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      padding: "6px 10px",
      borderRadius: "10px",
      border: "1px solid " + curBg.panelBorder,
      background: curBg.panelBg,
      color: curBg.textColor,
      fontSize: "11.5px",
      fontFamily: "'Noto Serif SC', serif",
      cursor: "pointer"
    };

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 1120,
          background: curBg.background,
          color: curBg.textColor,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          fontFamily: "'PingFang SC', 'Noto Serif SC', serif",
          transition: "background 0.4s ease"
        }
      },
      [
        // === 1. 顶部雅致导航栏 ===
        h("header", {
          key: "header",
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 14px 8px",
            gap: "8px",
            flexShrink: 0,
            zIndex: 10
          }
        }, [
          h("div", { key: "hl", style: { display: "flex", alignItems: "center", gap: "8px", minWidth: 0 } }, [
            h("button", {
              key: "back",
              type: "button",
              onClick: props.onBack,
              style: { ...btnStyle, padding: "6px 8px" },
              title: "返回情侣空间"
            }, Icons.BackIcon ? h(Icons.BackIcon, { size: 17, color: curBg.textColor }) : "返回"),
            h("div", { key: "title-wrap", style: { minWidth: 0 } }, [
              h("div", {
                key: "t1",
                style: {
                  fontSize: "14.5px",
                  fontWeight: "600",
                  letterSpacing: "1px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis"
                }
              }, "与" + charName + "的博古架"),
              h("div", {
                key: "t2",
                style: { fontSize: "10.5px", color: curBg.mutedColor, marginTop: "1px" }
              }, "已陈设 " + placedCountOnRack + " / 9 格 · 共藏 " + (collection.partnerItems || []).length + " 件")
            ])
          ]),
          h("div", { key: "hr", style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } }, [
            h("button", {
              key: "auto",
              type: "button",
              onClick: handleAutoArrange,
              style: btnStyle,
              title: "智能自动布展"
            }, [
              Icons.AutoArrangeIcon ? h(Icons.AutoArrangeIcon, { size: 14, color: "#b5813d" }) : null,
              h("span", { key: "s" }, "布展")
            ]),
            h("button", {
              key: "appear",
              type: "button",
              onClick: function () { setShowAppearPanel(function (v) { return !v; }); },
              style: btnStyle,
              title: "木料与光影设置"
            }, [
              Icons.PaletteIcon ? h(Icons.PaletteIcon, { size: 14, color: curBg.textColor }) : null,
              h("span", { key: "s" }, "外观")
            ]),
            h("button", {
              key: "vault",
              type: "button",
              onClick: function () { setPickerModal({ open: true, slotId: findFirstEmptySlotId() }); },
              style: btnStyle,
              title: "查看东汉工坊藏品库"
            }, [
              Icons.DrawerArchiveIcon ? h(Icons.DrawerArchiveIcon, { size: 14, color: curBg.textColor }) : null,
              h("span", { key: "s" }, "藏品")
            ])
          ])
        ]),

        // === 2. 收赠视角筛选胶囊 + 多架翻页器 ===
        h("div", {
          key: "subbar",
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "2px 14px 8px",
            gap: "8px",
            flexWrap: "wrap",
            flexShrink: 0,
            zIndex: 10
          }
        }, [
          h("div", { key: "dirs", style: { display: "flex", alignItems: "center", gap: "5px" } }, [
            { id: "all", label: "全部" },
            { id: "to_char", label: "赠予" + charName },
            { id: "to_user", label: charName + "所赠" }
          ].map(function (tab) {
            var active = directionFilter === tab.id;
            return h("button", {
              key: tab.id,
              type: "button",
              onClick: function () { setDirectionFilter(tab.id); },
              style: {
                padding: "4px 10px",
                borderRadius: "999px",
                fontSize: "11px",
                cursor: "pointer",
                border: active ? "1px solid #b88442" : ("1px solid " + curBg.panelBorder),
                background: active ? (isDarkBg ? "rgba(212,175,115,0.26)" : "rgba(184,132,66,0.16)") : curBg.panelBg,
                color: active ? (isDarkBg ? "#f6dca8" : "#6e461d") : curBg.mutedColor,
                fontWeight: active ? "600" : "400"
              }
            }, tab.label);
          })),
          // 多架位翻页器
          h("div", { key: "racks", style: { display: "flex", alignItems: "center", gap: "4px" } }, [
            shelfState && shelfState.racks && shelfState.racks.length > 1 && h("button", {
              key: "prev",
              type: "button",
              onClick: function () { handleSwitchRack(-1); },
              style: { ...btnStyle, padding: "4px 6px", borderRadius: "8px" }
            }, Icons.ChevronLeftIcon ? h(Icons.ChevronLeftIcon, { size: 13 }) : "<"),
            h("span", {
              key: "rname",
              style: {
                fontSize: "11.5px",
                padding: "3px 9px",
                borderRadius: "8px",
                background: curBg.panelBg,
                border: "1px solid " + curBg.panelBorder,
                color: curBg.textColor,
                letterSpacing: "0.6px"
              }
            }, (activeRack && activeRack.rackName) || "甲架 · 雅藏"),
            shelfState && shelfState.racks && shelfState.racks.length > 1 && h("button", {
              key: "next",
              type: "button",
              onClick: function () { handleSwitchRack(1); },
              style: { ...btnStyle, padding: "4px 6px", borderRadius: "8px" }
            }, Icons.ChevronRightIcon ? h(Icons.ChevronRightIcon, { size: 13 }) : ">"),
            h("button", {
              key: "add",
              type: "button",
              onClick: handleAddRack,
              title: "添置一座新博古架",
              style: { ...btnStyle, padding: "4px 6px", borderRadius: "8px" }
            }, Icons.PlusIcon ? h(Icons.PlusIcon, { size: 13 }) : "+")
          ])
        ]),

        // 换位模式提示条
        movingFromSlotId && h("div", {
          key: "move-banner",
          style: {
            margin: "0 14px 6px",
            padding: "7px 12px",
            borderRadius: "10px",
            background: "rgba(184, 132, 66, 0.18)",
            border: "1px solid rgba(184, 132, 66, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "12px",
            flexShrink: 0
          }
        }, [
          h("span", { key: "mtxt" }, "轻点博古架上的任意目标格即可完成移位"),
          h("button", {
            key: "mcancel",
            type: "button",
            onClick: function () { setMovingFromSlotId(null); },
            style: {
              border: "none",
              background: "transparent",
              color: isDarkBg ? "#f6dca8" : "#8c5723",
              fontWeight: "600",
              cursor: "pointer",
              fontSize: "12px"
            }
          }, "取消")
        ]),

        // === 3. 1:1 博古架居中自适应舞台（支持滚轮/双指拉近缩放与拖拽平移） ===
        h("main", {
          key: "stage",
          onWheel: handleStageWheel,
          onPointerDown: handleStagePointerDown,
          onPointerMove: handleStagePointerMove,
          onPointerUp: handleStagePointerUp,
          onPointerCancel: handleStagePointerUp,
          onDoubleClick: handleStageDoubleClick,
          style: {
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "4px 12px 16px",
            overflow: "hidden",
            position: "relative",
            touchAction: "none",
            cursor: viewport.scale > 1.01 ? "grab" : "default"
          }
        }, [
          loading
            ? h("div", { key: "ld", style: { fontSize: "13px", color: curBg.mutedColor, letterSpacing: "1px" } }, "正在拂尘理架…")
            : h("div", {
                key: "vp-box",
                style: {
                  height: "100%",
                  maxHeight: "100%",
                  maxWidth: "100%",
                  aspectRatio: "960 / 1740",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transform: "translate3d(" + viewport.x + "px, " + viewport.y + "px, 0) scale(" + viewport.scale + ")",
                  transformOrigin: "center center",
                  transition: dragRef.current.active ? "none" : "transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)",
                  willChange: "transform"
                }
              }, BogujiaSVG && shelfState && h(BogujiaSVG, {
                woodTheme: shelfState.woodTheme,
                bgTheme: shelfState.bgTheme,
                spotIntensity: shelfState.spotIntensity,
                rackSlots: rackSlots,
                liveItemsByUid: liveItemsByUid,
                directionFilter: directionFilter,
                showEmptyGuides: showEmptyGuides,
                movingFromSlotId: movingFromSlotId,
                openDrawers: openDrawers,
                unplacedCount: unplacedPartnerCount,
                onSlotClick: handleSlotClick,
                onToggleDrawer: handleToggleDrawer,
                onOpenPickerFromDrawer: handleOpenPickerFromDrawer
              })),

          // 右下角极简视野缩放控制条（纯手绘 SVG，零 Emoji）
          !loading && h("div", {
            key: "zoom-dock",
            onPointerDown: function (ev) { ev.stopPropagation(); },
            onDoubleClick: function (ev) { ev.stopPropagation(); },
            style: {
              position: "absolute",
              right: "14px",
              bottom: "16px",
              zIndex: 20,
              display: "flex",
              alignItems: "center",
              gap: "3px",
              padding: "4px 6px",
              borderRadius: "999px",
              background: curBg.panelBg,
              border: "1px solid " + curBg.panelBorder,
              backdropFilter: "blur(8px)",
              boxShadow: "0 4px 14px rgba(0,0,0,0.12)"
            }
          }, [
            h("button", {
              key: "zout",
              type: "button",
              title: "拉远视野",
              onClick: function () { zoomByStep(-0.35); },
              style: {
                border: "none",
                background: "transparent",
                color: curBg.textColor,
                width: "26px",
                height: "26px",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                opacity: viewport.scale <= 1.01 ? 0.38 : 1
              }
            }, Icons.ZoomOutIcon ? h(Icons.ZoomOutIcon, { size: 14, color: curBg.textColor }) : "-"),
            h("button", {
              key: "zpct",
              type: "button",
              title: "点击恢复全景",
              onClick: resetViewport,
              style: {
                border: "none",
                background: "transparent",
                color: curBg.textColor,
                fontSize: "11px",
                fontFamily: "monospace",
                minWidth: "40px",
                padding: "0 3px",
                cursor: "pointer"
              }
            }, Math.round(viewport.scale * 100) + "%"),
            h("button", {
              key: "zin",
              type: "button",
              title: "拉近视野查看细节",
              onClick: function () { zoomByStep(0.35); },
              style: {
                border: "none",
                background: "transparent",
                color: curBg.textColor,
                width: "26px",
                height: "26px",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                opacity: viewport.scale >= 3.18 ? 0.38 : 1
              }
            }, Icons.ZoomInIcon ? h(Icons.ZoomInIcon, { size: 14, color: curBg.textColor }) : "+"),
            viewport.scale > 1.02 && h("button", {
              key: "zrst",
              type: "button",
              title: "复位全景",
              onClick: resetViewport,
              style: {
                border: "none",
                borderLeft: "1px solid " + curBg.panelBorder,
                background: "transparent",
                color: "#b5813d",
                width: "26px",
                height: "26px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                marginLeft: "2px",
                paddingLeft: "4px"
              }
            }, Icons.ResetViewIcon ? h(Icons.ResetViewIcon, { size: 13, color: "#b5813d" }) : "1x")
          ])
        ]),

        // === 4. Toast 轻提示 ===
        toastMsg && h("div", {
          key: "toast",
          style: {
            position: "fixed",
            bottom: "28px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1300,
            padding: "8px 18px",
            borderRadius: "999px",
            background: "rgba(32, 22, 18, 0.90)",
            border: "1px solid rgba(224, 182, 115, 0.45)",
            color: "#f7ecd9",
            fontSize: "12px",
            letterSpacing: "0.6px",
            boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
            pointerEvents: "none"
          }
        }, toastMsg),

        // === 5. 外观与光影调节抽屉 ===
        showAppearPanel && shelfState && h("div", {
          key: "appear-mask",
          onClick: function () { setShowAppearPanel(false); },
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 1200,
            background: "rgba(18, 12, 9, 0.42)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center"
          }
        }, h("div", {
          onClick: function (ev) { ev.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "480px",
            borderRadius: "20px 20px 0 0",
            background: isDarkBg ? "#221a16" : "#fbf6ee",
            borderTop: "1px solid " + curBg.panelBorder,
            padding: "16px 18px 24px",
            color: curBg.textColor,
            boxShadow: "0 -10px 30px rgba(0,0,0,0.22)"
          }
        }, [
          h("div", { key: "ah", style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" } }, [
            h("span", { key: "t", style: { fontSize: "14px", fontWeight: "600", letterSpacing: "1px" } }, "木料与展厅光影"),
            h("button", {
              key: "c",
              type: "button",
              onClick: function () { setShowAppearPanel(false); },
              style: { border: "none", background: "transparent", color: curBg.mutedColor, cursor: "pointer", padding: "4px" }
            }, Icons.CloseIcon ? h(Icons.CloseIcon, { size: 17 }) : "关闭")
          ]),
          // 木料选择
          h("div", { key: "w-lbl", style: { fontSize: "11.5px", color: curBg.mutedColor, marginBottom: "7px" } }, "架身木料"),
          h("div", { key: "w-grid", style: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "7px", marginBottom: "14px" } },
            Object.values(Engine.WOOD_THEMES).map(function (wt) {
              var active = shelfState.woodTheme === wt.id;
              return h("button", {
                key: wt.id,
                type: "button",
                onClick: function () { commitState({ ...shelfState, woodTheme: wt.id }); },
                style: {
                  padding: "7px 4px",
                  borderRadius: "10px",
                  border: active ? "1.5px solid #c99449" : ("1px solid " + curBg.panelBorder),
                  background: active ? "rgba(201,148,73,0.14)" : "transparent",
                  color: curBg.textColor,
                  fontSize: "11px",
                  cursor: "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "5px"
                }
              }, [
                h("span", {
                  key: "sw",
                  style: {
                    width: "22px",
                    height: "22px",
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, " + wt.backBase + " 0%, " + wt.frontBase + " 65%)",
                    border: "1px solid rgba(255,255,255,0.28)"
                  }
                }),
                h("span", { key: "lb" }, wt.label)
              ]);
            })
          ),
          // 展厅背景
          h("div", { key: "b-lbl", style: { fontSize: "11.5px", color: curBg.mutedColor, marginBottom: "7px" } }, "展厅底色"),
          h("div", { key: "b-grid", style: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "7px", marginBottom: "14px" } },
            Object.values(Engine.BG_THEMES).map(function (bt) {
              var active = shelfState.bgTheme === bt.id;
              return h("button", {
                key: bt.id,
                type: "button",
                onClick: function () { commitState({ ...shelfState, bgTheme: bt.id }); },
                style: {
                  padding: "7px 8px",
                  borderRadius: "9px",
                  border: active ? "1.5px solid #c99449" : ("1px solid " + curBg.panelBorder),
                  background: active ? "rgba(201,148,73,0.16)" : "transparent",
                  color: curBg.textColor,
                  fontSize: "11.5px",
                  cursor: "pointer"
                }
              }, bt.label);
            })
          ),
          // 层板暖金射灯强度
          h("div", { key: "s-row", style: { marginBottom: "14px" } }, [
            h("div", { key: "sl", style: { display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: curBg.mutedColor, marginBottom: "5px" } }, [
              h("span", { key: "a" }, "层板暖金射灯强度"),
              h("span", { key: "b", style: { color: "#b88442", fontFamily: "monospace" } }, Math.round(shelfState.spotIntensity) + "%")
            ]),
            h("input", {
              key: "sr",
              type: "range",
              min: 0,
              max: 160,
              value: shelfState.spotIntensity,
              onChange: function (ev) {
                var val = Number(ev.target.value) || 0;
                commitState({ ...shelfState, spotIntensity: val });
              },
              style: { width: "100%", accentColor: "#c99449" }
            })
          ]),
          // 空位虚线指引开关
          h("div", { key: "g-row", style: { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "12px" } }, [
            h("span", { key: "gl" }, "显示空展位轻点指引"),
            h("button", {
              key: "gb",
              type: "button",
              onClick: function () { setShowEmptyGuides(function (v) { return !v; }); },
              style: {
                padding: "4px 12px",
                borderRadius: "999px",
                border: "1px solid " + curBg.panelBorder,
                background: showEmptyGuides ? "rgba(184,132,66,0.22)" : "transparent",
                color: curBg.textColor,
                fontSize: "11.5px",
                cursor: "pointer"
              }
            }, showEmptyGuides ? "已开启" : "已隐藏")
          ])
        ])),

        // === 6. 东汉工坊选物上架抽屉 ===
        pickerModal.open && h("div", {
          key: "picker-mask",
          onClick: function () { setPickerModal({ open: false, slotId: null }); },
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 1210,
            background: "rgba(18, 12, 9, 0.48)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center"
          }
        }, h("div", {
          onClick: function (ev) { ev.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "520px",
            maxHeight: "76vh",
            borderRadius: "20px 20px 0 0",
            background: isDarkBg ? "#221a16" : "#fbf6ee",
            borderTop: "1px solid " + curBg.panelBorder,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            color: curBg.textColor
          }
        }, [
          h("div", { key: "ph", style: { padding: "14px 16px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid " + curBg.panelBorder } }, [
            h("div", { key: "pt" }, [
              h("div", { key: "t1", style: { fontSize: "14px", fontWeight: "600", letterSpacing: "0.8px" } }, "东汉工坊藏品库"),
              h("div", { key: "t2", style: { fontSize: "11px", color: curBg.mutedColor, marginTop: "2px" } }, "点选任一作品即可陈设至博古架")
            ]),
            h("button", {
              key: "pc",
              type: "button",
              onClick: function () { setPickerModal({ open: false, slotId: null }); },
              style: { border: "none", background: "transparent", color: curBg.mutedColor, cursor: "pointer", padding: "4px" }
            }, Icons.CloseIcon ? h(Icons.CloseIcon, { size: 17 }) : "关闭")
          ]),
          // 范围切换 + 工坊分类筛选
          h("div", { key: "pfilters", style: { padding: "10px 14px 6px", display: "flex", flexDirection: "column", gap: "8px", borderBottom: "1px solid " + curBg.panelBorder } }, [
            h("div", { key: "scope", style: { display: "flex", gap: "6px" } }, [
              { id: "partner", label: "与" + charName + "相关 (" + (collection.partnerItems || []).length + ")" },
              { id: "unassigned", label: "行囊未归属 (" + (collection.unassignedItems || []).length + ")" },
              { id: "all", label: "全部工坊 (" + (collection.allItems || []).length + ")" }
            ].map(function (sc) {
              var active = pickerScope === sc.id;
              return h("button", {
                key: sc.id,
                type: "button",
                onClick: function () { setPickerScope(sc.id); },
                style: {
                  padding: "4px 9px",
                  borderRadius: "8px",
                  fontSize: "11px",
                  cursor: "pointer",
                  border: active ? "1px solid #b88442" : ("1px solid " + curBg.panelBorder),
                  background: active ? "rgba(184,132,66,0.18)" : "transparent",
                  color: active ? (isDarkBg ? "#f6dca8" : "#6e461d") : curBg.mutedColor
                }
              }, sc.label);
            })),
            h("div", { key: "wbar", style: { display: "flex", gap: "5px", overflowX: "auto", paddingBottom: "2px" } }, [
              { id: "all", label: "全部器物" },
              { id: "porcelain", label: "名瓷" },
              { id: "sachet", label: "香囊" },
              { id: "cake", label: "蛋糕" },
              { id: "han_ice", label: "冰饮" },
              { id: "drink", label: "茶饮" },
              { id: "doll", label: "棉娃" }
            ].map(function (wt) {
              var active = pickerWorkshopTab === wt.id;
              return h("button", {
                key: wt.id,
                type: "button",
                onClick: function () { setPickerWorkshopTab(wt.id); },
                style: {
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  padding: "4px 9px",
                  borderRadius: "999px",
                  fontSize: "11px",
                  whiteSpace: "nowrap",
                  cursor: "pointer",
                  border: active ? "1px solid #b88442" : ("1px solid " + curBg.panelBorder),
                  background: active ? "rgba(184,132,66,0.16)" : "transparent",
                  color: active ? (isDarkBg ? "#f6dca8" : "#6e461d") : curBg.mutedColor
                }
              }, [
                wt.id !== "all" && Icons.WorkshopIcon ? h(Icons.WorkshopIcon, { key: "wi", workshop: wt.id, size: 12 }) : null,
                h("span", { key: "wl" }, wt.label)
              ]);
            }))
          ]),
          // 藏品网格列表
          h("div", {
            key: "plist",
            style: {
              flex: 1,
              overflowY: "auto",
              padding: "12px 14px 22px",
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "10px",
              alignContent: "start"
            }
          }, pickerList.length === 0
            ? h("div", {
                style: {
                  gridColumn: "1 / -1",
                  textAlign: "center",
                  padding: "36px 16px",
                  color: curBg.mutedColor,
                  fontSize: "12.5px",
                  lineHeight: 1.7
                }
              }, "当前筛选下暂无东汉工坊手作，可切换上方范围，或前往「东汉工坊」与" + charName + "共创。")
            : pickerList.map(function (it) {
                var isPlaced = placedUidSet.has(it.uid);
                var sealChar = it.direction === "to_char" ? "赠" : (it.direction === "to_user" ? "礼" : "藏");
                return h("div", {
                  key: it.uid,
                  onClick: function () { handlePickItem(it); },
                  style: {
                    borderRadius: "12px",
                    overflow: "hidden",
                    border: isPlaced ? "1.5px solid #b88442" : ("1px solid " + curBg.panelBorder),
                    background: isDarkBg ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.75)",
                    cursor: "pointer",
                    position: "relative",
                    display: "flex",
                    flexDirection: "column"
                  }
                }, [
                  h("div", {
                    key: "imgw",
                    style: {
                      width: "100%",
                      aspectRatio: "1 / 1",
                      background: "#e7dbc7",
                      position: "relative",
                      overflow: "hidden"
                    }
                  }, [
                    it.image && h("img", {
                      key: "im",
                      src: it.image,
                      alt: it.title,
                      style: { width: "100%", height: "100%", objectFit: "cover", display: "block" }
                    }),
                    h("span", {
                      key: "sl",
                      style: {
                        position: "absolute",
                        top: "5px",
                        right: "5px",
                        width: "18px",
                        height: "18px",
                        borderRadius: "4px",
                        background: it.direction === "to_char" ? "#9e3b2e" : (it.direction === "to_user" ? "#b8823c" : "#5a6b5e"),
                        color: "#fdf6ea",
                        fontSize: "10.5px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }
                    }, sealChar),
                    isPlaced && h("span", {
                      key: "pl",
                      style: {
                        position: "absolute",
                        left: "5px",
                        bottom: "5px",
                        padding: "1px 6px",
                        borderRadius: "4px",
                        background: "rgba(32,22,18,0.82)",
                        color: "#f2d29b",
                        fontSize: "9.5px"
                      }
                    }, "已陈设")
                  ]),
                  h("div", { key: "meta", style: { padding: "6px 7px 7px" } }, [
                    h("div", {
                      key: "nm",
                      style: { fontSize: "11.5px", fontWeight: "600", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
                    }, it.title),
                    h("div", {
                      key: "sub",
                      style: { fontSize: "10px", color: curBg.mutedColor, marginTop: "2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
                    }, it.workshopShort + (it.createdAt ? (" · " + formatDateShort(it.createdAt)) : ""))
                  ])
                ]);
              })
          )
        ])),

        // === 7. 雅玩鉴赏卡（点击已陈列展品） ===
        inspectModal && inspectModal.item && h("div", {
          key: "inspect-mask",
          onClick: function () { setInspectModal(null); },
          style: {
            position: "fixed",
            inset: 0,
            zIndex: 1220,
            background: "rgba(18, 12, 9, 0.56)",
            backdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "18px"
          }
        }, h("div", {
          onClick: function (ev) { ev.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "390px",
            maxHeight: "84vh",
            overflowY: "auto",
            borderRadius: "18px",
            background: isDarkBg ? "#231b17" : "#fbf6ee",
            border: "1px solid " + curBg.panelBorder,
            boxShadow: "0 16px 40px rgba(0,0,0,0.32)",
            color: curBg.textColor,
            padding: "16px"
          }
        }, [
          // 顶栏
          h("div", { key: "ih", style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" } }, [
            h("span", {
              key: "dir",
              style: {
                fontSize: "11px",
                padding: "3px 9px",
                borderRadius: "999px",
                background: inspectModal.item.direction === "to_char" ? "rgba(158,59,46,0.14)" : "rgba(184,130,60,0.16)",
                color: inspectModal.item.direction === "to_char" ? (isDarkBg ? "#f0a095" : "#9e3b2e") : (isDarkBg ? "#f2d096" : "#8a5a1e"),
                border: "1px solid rgba(184,130,60,0.28)"
              }
            }, getDirectionLabel(inspectModal.item.direction, charName)),
            h("button", {
              key: "ic",
              type: "button",
              onClick: function () { setInspectModal(null); },
              style: { border: "none", background: "transparent", color: curBg.mutedColor, cursor: "pointer", padding: "3px" }
            }, Icons.CloseIcon ? h(Icons.CloseIcon, { size: 17 }) : "关闭")
          ]),
          // 高清图展示
          h("div", {
            key: "iimg",
            style: {
              width: "100%",
              maxHeight: "260px",
              borderRadius: "12px",
              overflow: "hidden",
              background: "#eadfc9",
              border: "1px solid " + curBg.panelBorder,
              marginBottom: "12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }
          }, (inspectModal.item.image || inspectModal.item.thumb) && h("img", {
            src: inspectModal.item.image || inspectModal.item.thumb,
            alt: inspectModal.item.title,
            style: { width: "100%", maxHeight: "260px", objectFit: "contain", display: "block" }
          })),
          // 标题与出处
          h("div", { key: "ititle", style: { fontSize: "16px", fontWeight: "600", letterSpacing: "0.8px" } }, inspectModal.item.title),
          h("div", { key: "isub", style: { fontSize: "11px", color: curBg.mutedColor, marginTop: "3px", display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" } }, [
            Icons.WorkshopIcon ? h(Icons.WorkshopIcon, { key: "wi", workshop: inspectModal.item.workshop, size: 13 }) : null,
            h("span", { key: "wl" }, inspectModal.item.workshopLabel),
            inspectModal.item.createdAt && h("span", { key: "dt" }, "· " + formatDateShort(inspectModal.item.createdAt)),
            inspectModal.item.isArchivedSnapshot && h("span", { key: "ar", style: { color: "#b5813d" } }, "· 旧藏留影")
          ]),
          inspectModal.item.plaqueText && h("div", {
            key: "plaque",
            style: {
              marginTop: "10px",
              padding: "6px 10px",
              borderRadius: "8px",
              background: isDarkBg ? "rgba(212,175,115,0.10)" : "rgba(184,132,66,0.10)",
              borderLeft: "2.5px solid #b88442",
              fontSize: "12px",
              letterSpacing: "1px"
            }
          }, "题铭：「" + inspectModal.item.plaqueText + "」"),
          inspectModal.item.desc && h("p", {
            key: "desc",
            style: { fontSize: "12px", lineHeight: 1.65, color: curBg.mutedColor, marginTop: "8px", marginBottom: 0 }
          }, inspectModal.item.desc),
          inspectModal.item.reviewText && h("div", {
            key: "rev",
            style: {
              marginTop: "10px",
              padding: "9px 11px",
              borderRadius: "10px",
              background: isDarkBg ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.72)",
              border: "1px solid " + curBg.panelBorder,
              fontSize: "12px",
              lineHeight: 1.65
            }
          }, [
            h("div", { key: "rl", style: { fontSize: "10.5px", color: "#b5813d", marginBottom: "3px", fontWeight: "600" } }, charName + "当年赏评"),
            h("div", { key: "rt" }, "“" + inspectModal.item.reviewText + "”")
          ]),
          // 装裱窗格一键切换
          h("div", { key: "fsec", style: { marginTop: "12px", paddingTop: "10px", borderTop: "1px solid " + curBg.panelBorder } }, [
            h("div", { key: "fl", style: { fontSize: "11px", color: curBg.mutedColor, marginBottom: "6px", display: "flex", alignItems: "center", gap: "5px" } }, [
              Icons.FrameIcon ? h(Icons.FrameIcon, { key: "fi", size: 13 }) : null,
              h("span", { key: "ft" }, "博古装裱窗格")
            ]),
            h("div", { key: "fgrid", style: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "6px" } },
              (Engine ? Engine.FRAME_SHAPES : []).map(function (fs) {
                var active = (inspectModal.item.frameShape || "object") === fs.id;
                return h("button", {
                  key: fs.id,
                  type: "button",
                  onClick: function () { handleChangeFrameShape(fs.id); },
                  style: {
                    padding: "5px 4px",
                    borderRadius: "8px",
                    fontSize: "11px",
                    cursor: "pointer",
                    border: active ? "1.5px solid #b88442" : ("1px solid " + curBg.panelBorder),
                    background: active ? "rgba(184,132,66,0.16)" : "transparent",
                    color: curBg.textColor
                  }
                }, fs.label);
              })
            )
          ]),
          // 底部操作栏
          h("div", { key: "acts", style: { marginTop: "14px", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "7px" } }, [
            h("button", {
              key: "mv",
              type: "button",
              onClick: function () {
                var sid = inspectModal.slotId;
                setInspectModal(null);
                setMovingFromSlotId(sid);
              },
              style: btnStyle
            }, [
              Icons.SwapIcon ? h(Icons.SwapIcon, { size: 13 }) : null,
              h("span", { key: "s" }, "移位")
            ]),
            h("button", {
              key: "ch",
              type: "button",
              onClick: function () {
                var sid = inspectModal.slotId;
                setInspectModal(null);
                setPickerModal({ open: true, slotId: sid });
              },
              style: btnStyle
            }, [
              Icons.DrawerArchiveIcon ? h(Icons.DrawerArchiveIcon, { size: 13 }) : null,
              h("span", { key: "s" }, "更换")
            ]),
            h("button", {
              key: "rm",
              type: "button",
              onClick: handleRemoveFromInspect,
              style: { ...btnStyle, color: isDarkBg ? "#e59a8e" : "#9e3b2e" }
            }, [
              Icons.RemoveIcon ? h(Icons.RemoveIcon, { size: 13, color: isDarkBg ? "#e59a8e" : "#9e3b2e" }) : null,
              h("span", { key: "s" }, "撤下")
            ])
          ])
        ]))
      ]
    );
  }

  global.CoupleBogujiaEntryCard = CoupleBogujiaEntryCard;
  global.CoupleBogujiaPage = CoupleBogujiaPage;
})(window);
