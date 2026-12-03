const {
  useState,
  useEffect,
  useRef
} = React;
const _store = {
  get: async k => {
    const v = localStorage.getItem(k);
    return v === null ? null : {
      key: k,
      value: v
    };
  },
  set: async (k, v) => {
    localStorage.setItem(k, v);
    return {
      key: k,
      value: v
    };
  }
};
window.storage = window.storage || _store;

// ---------- Helpers ----------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const todayISO = () => new Date().toISOString();
const fmtDateTime = iso => new Date(iso).toLocaleString("fr-FR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit"
});
const fmtDate = iso => new Date(iso).toLocaleDateString("fr-FR", {
  day: "2-digit",
  month: "short",
  year: "numeric"
});
const normalize = s => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

// Prénom NOM — compatible données existantes (name) et nouveau format (prenom+nom)
function studentDisplayName(s) {
  if (s && (s.prenom || s.nom)) return `${s.prenom || ""} ${s.nom || ""}`.trim();
  return s?.name || "";
}

// NOM Prénom — pour les listes
function studentDisplayNameReversed(s) {
  if (s && (s.prenom || s.nom)) return `${s.nom || ""} ${s.prenom || ""}`.trim();
  return s?.name || "";
}

// Nom de famille utilisé pour le tri alphabétique
function studentLastName(s) {
  if (s && s.nom) return s.nom;
  const parts = (s?.name || "").trim().split(" ");
  return parts.length > 1 ? parts.slice(1).join(" ") : s?.name || "";
}

// Pour les chaînes déjà stockées sous forme "Prénom Nom" (ex: tirages déjà
// enregistrés) : inverse en "Nom Prénom" pour l'affichage dans les listes.
function reverseName(full) {
  const parts = (full || "").trim().split(" ");
  if (parts.length < 2) return full || "";
  return `${parts.slice(1).join(" ")} ${parts[0]}`;
}

// Label affiché sur la roue : prénom seul si unique, sinon prénom + initiale(s) du nom
// pour distinguer les homonymes dans la même classe.
function wheelLabel(student, allPool) {
  const prenom = student.prenom || (student.name || "").split(" ")[0] || "";
  const nom = student.nom || (student.name || "").split(" ").slice(1).join(" ") || "";
  const homonyms = allPool.filter(s => {
    const p = s.prenom || (s.name || "").split(" ")[0] || "";
    return s.id !== student.id && normalize(p) === normalize(prenom);
  });
  if (homonyms.length === 0) return prenom;
  // Find how many letters of the last name are needed to disambiguate
  const otherNoms = homonyms.map(s => s.nom || (s.name || "").split(" ").slice(1).join(" ") || "");
  let letters = 1;
  while (letters <= nom.length) {
    const prefix = normalize(nom.slice(0, letters));
    if (otherNoms.every(n => normalize(n.slice(0, letters)) !== prefix)) break;
    letters++;
  }
  const initial = nom.slice(0, letters);
  return initial ? `${prenom} ${initial}.` : prenom;
}
const STORAGE_KEY = "tirage-au-sort-data-v1";
const emptyData = () => ({
  classes: [],
  draws: [],
  // { id, classId, className, date, studentIds: [], studentNames: {id:name} }
  overrides: {},
  // { [studentId]: { reintegratedAt: iso } }
  settings: {
    drawCount: 1,
    cooldownEnabled: true,
    cooldownAmount: 1,
    cooldownUnit: "weeks",
    // hours | days | weeks | months
    maxDrawsEnabled: false,
    maxDraws: 3,
    weighted: true,
    // favor students drawn less often
    sound: true,
    theme: "dark",
    // dark | light
    spinDuration: "" // secondes ; vide = valeur par défaut (3.6s)
  }
});

// Vivid, high-contrast palette — chosen for visibility on a projector screen.
const COLORS = ["#6C5CE7", "#E84393", "#00B894", "#FDCB6E", "#0984E3", "#E17055", "#00CEC9", "#A29BFE", "#FF7675", "#55EFC4"];
function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = h * 31 + str.charCodeAt(i) | 0;
  }
  return Math.abs(h);
}
function colorForStudent(s) {
  const idx = typeof s.colorIndex === "number" ? s.colorIndex : hashCode(s.id);
  return COLORS[idx % COLORS.length];
}
function addCooldown(date, amount, unit) {
  const d = new Date(date);
  switch (unit) {
    case "hours":
      return new Date(d.getTime() + amount * 60 * 60 * 1000);
    case "days":
      return new Date(d.getTime() + amount * 24 * 60 * 60 * 1000);
    case "weeks":
      return new Date(d.getTime() + amount * 7 * 24 * 60 * 60 * 1000);
    case "months":
      {
        const nd = new Date(d);
        nd.setMonth(nd.getMonth() + amount);
        return nd;
      }
    default:
      return d;
  }
}
function remainingLabel(until) {
  const ms = until.getTime() - Date.now();
  if (ms <= 0) return "bientôt";
  const hours = Math.ceil(ms / (1000 * 60 * 60));
  if (hours < 24) return `${hours} h`;
  const days = Math.ceil(hours / 24);
  if (days < 14) return `${days} j`;
  const weeks = Math.ceil(days / 7);
  if (weeks < 9) return `${weeks} sem.`;
  const months = Math.ceil(days / 30);
  return `${months} mois`;
}

// ---------- UI atoms ----------
const overlayStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(27,38,59,0.45)",
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "center",
  zIndex: 100
};
const cardStyle = {
  background: "var(--panel)",
  width: "100%",
  maxWidth: 480,
  borderRadius: "18px 18px 0 0",
  padding: "22px 20px calc(20px + env(safe-area-inset-bottom))",
  boxShadow: "0 -8px 30px rgba(27,38,59,0.25)",
  borderTop: "3px solid var(--accent1)"
};
const btnBase = {
  border: "none",
  borderRadius: 10,
  padding: "10px 16px",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "var(--font-body)"
};
const btnPrimary = {
  ...btnBase,
  background: "var(--accent1)",
  color: "#fff"
};
const btnDanger = {
  ...btnBase,
  background: "var(--danger)",
  color: "#fff"
};
const btnGhost = {
  ...btnBase,
  background: "transparent",
  color: "var(--text-soft)",
  border: "1px solid var(--rule)"
};
function ConfirmModal({
  open,
  title,
  message,
  onConfirm,
  onCancel,
  confirmLabel = "Confirmer",
  danger,
  hideCancel
}) {
  if (!open) return null;
  return /*#__PURE__*/React.createElement("div", {
    style: overlayStyle
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      ...cardStyle,
      maxWidth: 380
    }
  }, /*#__PURE__*/React.createElement("h3", {
    style: {
      fontFamily: "var(--font-display)",
      fontSize: 19,
      margin: "0 0 8px",
      color: "var(--text)"
    }
  }, title), /*#__PURE__*/React.createElement("p", {
    style: {
      fontSize: 14.5,
      color: "var(--text-soft)",
      margin: "0 0 18px",
      lineHeight: 1.5
    }
  }, message), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      gap: 10,
      justifyContent: "flex-end"
    }
  }, !hideCancel && /*#__PURE__*/React.createElement("button", {
    onClick: onCancel,
    style: btnGhost
  }, "Annuler"), /*#__PURE__*/React.createElement("button", {
    onClick: onConfirm,
    style: danger ? btnDanger : btnPrimary
  }, confirmLabel))));
}

// ---------- Wheel ----------
function Wheel({
  pool,
  rotation,
  spinning,
  onTransitionEnd,
  size = 300,
  duration = 3.6
}) {
  const n = pool.length;
  const sliceAngle = n > 0 ? 360 / n : 360;
  const hubRadius = size * 0.085;
  const labelLen = size / 2 - 14;
  const gradientStops = [];
  for (let i = 0; i < n; i++) {
    const color = colorForStudent(pool[i]);
    gradientStops.push(`${color} ${i * sliceAngle}deg ${(i + 1) * sliceAngle}deg`);
  }
  const background = n > 0 ? `conic-gradient(${gradientStops.join(",")})` : "var(--rule)";
  return /*#__PURE__*/React.createElement("div", {
    className: "wheel-wrap",
    style: {
      width: size,
      height: size
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "wheel-pointer"
  }, "▼"), /*#__PURE__*/React.createElement("div", {
    className: "wheel-disc",
    style: {
      width: size,
      height: size,
      background,
      transform: `rotate(${rotation}deg)`,
      transition: spinning ? `transform ${duration}s cubic-bezier(0.12,0.67,0.1,0.99)` : "none"
    },
    onTransitionEnd: onTransitionEnd
  }, pool.map((s, i) => {
    // conic-gradient angles are measured clockwise from the top (12 o'clock = 0deg),
    // while a CSS rotate(0deg) on an unrotated element points right (3 o'clock).
    // Subtracting 90deg re-aligns the label with the actual slice it sits in.
    const angle = i * sliceAngle + sliceAngle / 2 - 90;
    const label = wheelLabel(s, pool);
    return /*#__PURE__*/React.createElement("div", {
      key: s.id,
      className: "wheel-label",
      style: {
        width: labelLen,
        transform: `rotate(${angle}deg)`
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        marginLeft: hubRadius + 6,
        fontSize: n > 14 ? 11 : n > 8 ? 12.5 : 14
      }
    }, label));
  })), /*#__PURE__*/React.createElement("div", {
    className: "wheel-hub",
    style: {
      width: hubRadius * 2,
      height: hubRadius * 2
    }
  }, "🎯"));
}
function pickNext(pool, currentRotation, weights) {
  let winner;
  if (weights) {
    const total = pool.reduce((s, p) => s + (weights[p.id] ?? 1), 0);
    let r = Math.random() * total;
    winner = pool[pool.length - 1];
    for (const p of pool) {
      r -= weights[p.id] ?? 1;
      if (r <= 0) {
        winner = p;
        break;
      }
    }
  } else {
    winner = pool[Math.floor(Math.random() * pool.length)];
  }
  const winnerIndex = pool.findIndex(p => p.id === winner.id);
  const sliceAngle = 360 / pool.length;
  const winnerCenterAngle = winnerIndex * sliceAngle + sliceAngle / 2;
  const spins = 4 + Math.floor(Math.random() * 2);
  const base = currentRotation - currentRotation % 360;
  const targetRotation = base + spins * 360 + (360 - winnerCenterAngle) % 360;
  return {
    winner,
    rotation: targetRotation
  };
}

// ---------- App ----------
function App() {
  const [data, setData] = useState(emptyData());
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState("roue");
  const [selectedClassId, setSelectedClassId] = useState(null);
  const [roundState, setRoundState] = useState(null);
  const [toast, setToast] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [deleteDrawEntry, setDeleteDrawEntry] = useState(null); // {drawId, studentId}
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(null);
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);
  const [importError, setImportError] = useState(null);
  const fileInputRef = useRef(null);
  const [pendingRosterImport, setPendingRosterImport] = useState(null); // parsed roster awaiting confirmation
  const [rosterImportError, setRosterImportError] = useState(null);
  const rosterFileInputRef = useRef(null);
  useEffect(() => {
    (async () => {
      try {
        const res = await window.storage.get(STORAGE_KEY, false);
        if (res && res.value) {
          const parsed = JSON.parse(res.value);
          setData({
            ...emptyData(),
            ...parsed,
            settings: {
              ...emptyData().settings,
              ...(parsed.settings || {})
            }
          });
        }
      } catch (e) {}
      setLoaded(true);
    })();
  }, []);
  useEffect(() => {
    if (!loaded) return;
    window.storage.set(STORAGE_KEY, JSON.stringify(data), false).catch(() => {});
  }, [data, loaded]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (data.classes.length && !selectedClassId) setSelectedClassId(data.classes[0].id);
    if (selectedClassId && !data.classes.find(c => c.id === selectedClassId)) {
      setSelectedClassId(data.classes[0]?.id || null);
    }
  }, [data.classes, selectedClassId]);

  // ---- classes / students ----
  function addClass(name) {
    if (!name.trim()) return;
    const c = {
      id: uid(),
      name: name.trim(),
      students: []
    };
    setData(d => ({
      ...d,
      classes: [...d.classes, c]
    }));
    setSelectedClassId(cur => cur || c.id);
  }
  function deleteClass(classId) {
    setData(d => ({
      ...d,
      classes: d.classes.filter(c => c.id !== classId)
    }));
  }
  function duplicateClass(classId, name) {
    const newName = (name || "").trim();
    if (!newName) return false;
    if (data.classes.some(c => normalize(c.name) === normalize(newName))) {
      setToast("Une classe porte déjà ce nom");
      return false;
    }
    setData(d => {
      const src = d.classes.find(c => c.id === classId);
      if (!src) return d;
      const copy = {
        ...src,
        id: uid(),
        name: newName,
        students: src.students.map(st => ({
          ...st,
          id: uid()
        }))
      };
      return {
        ...d,
        classes: [...d.classes, copy]
      };
    });
    setToast(`Classe « ${newName} » créée`);
    return true;
  }
  function addStudent(classId, prenom, nom, sexe) {
    if (!prenom.trim() && !nom.trim()) return;
    setData(d => {
      const totalStudents = d.classes.reduce((sum, c) => sum + c.students.length, 0);
      const colorIndex = totalStudents % COLORS.length;
      return {
        ...d,
        classes: d.classes.map(c => c.id === classId ? {
          ...c,
          students: [...c.students, {
            id: uid(),
            prenom: prenom.trim(),
            nom: nom.trim(),
            sexe: sexe || "",
            colorIndex
          }].sort((a, b) => studentLastName(a).localeCompare(studentLastName(b), "fr", {
            sensitivity: "base"
          }))
        } : c)
      };
    });
  }
  function deleteStudent(classId, studentId) {
    setData(d => ({
      ...d,
      classes: d.classes.map(c => c.id === classId ? {
        ...c,
        students: c.students.filter(s => s.id !== studentId)
      } : c)
    }));
  }
  function updateStudent(classId, studentId, patch) {
    setData(d => ({
      ...d,
      classes: d.classes.map(c => c.id === classId ? {
        ...c,
        students: c.students.map(s => s.id === studentId ? {
          ...s,
          ...patch
        } : s).sort((a, b) => studentLastName(a).localeCompare(studentLastName(b), "fr", {
          sensitivity: "base"
        }))
      } : c)
    }));
  }

  // ---- settings ----
  function updateSettings(patch) {
    setData(d => ({
      ...d,
      settings: {
        ...d.settings,
        ...patch
      }
    }));
  }

  // ---- exclusion logic ----
  function getStudentDrawDates(studentId) {
    const override = data.overrides[studentId];
    const reintegratedAt = override ? override.reintegratedAt : null;
    return data.draws.filter(dr => dr.studentIds.includes(studentId)).map(dr => dr.date).filter(date => !reintegratedAt || date > reintegratedAt).sort().reverse();
  }
  function getExclusion(studentId) {
    const dates = getStudentDrawDates(studentId);
    const {
      settings
    } = data;
    if (settings.maxDrawsEnabled && settings.maxDraws > 0 && dates.length >= settings.maxDraws) {
      return {
        reason: "max",
        count: dates.length
      };
    }
    if (settings.cooldownEnabled && dates.length > 0) {
      const until = addCooldown(dates[0], settings.cooldownAmount, settings.cooldownUnit);
      if (until.getTime() > Date.now()) {
        return {
          reason: "cooldown",
          until
        };
      }
    }
    return null;
  }
  function reintegrate(studentId) {
    setData(d => ({
      ...d,
      overrides: {
        ...d.overrides,
        [studentId]: {
          reintegratedAt: todayISO()
        }
      }
    }));
    setToast("Élève réintégré au tirage");
  }
  const selectedClass = data.classes.find(c => c.id === selectedClassId) || null;
  const withName = s => ({
    ...s,
    name: studentDisplayName(s)
  });
  const eligibleStudents = selectedClass ? selectedClass.students.filter(s => !getExclusion(s.id)).map(withName) : [];
  const excludedStudents = selectedClass ? selectedClass.students.map(s => ({
    ...withName(s),
    exclusion: getExclusion(s.id)
  })).filter(s => s.exclusion) : [];
  const allDrawCounts = (() => {
    const counts = {};
    data.draws.forEach(dr => dr.studentIds.forEach(id => counts[id] = (counts[id] || 0) + 1));
    return counts;
  })();

  // ---- draw flow ----
  function startDraw() {
    if (!selectedClass) return;
    const pool = eligibleStudents;
    if (pool.length === 0) {
      setToast("Aucun élève disponible pour ce tirage");
      return;
    }
    const targetCount = Math.min(data.settings.drawCount, pool.length);
    const weights = data.settings.weighted ? Object.fromEntries(pool.map(s => [s.id, 1 / (1 + (allDrawCounts[s.id] || 0))])) : null;
    const {
      winner,
      rotation
    } = pickNext(pool, 0, weights);
    setRoundState({
      classId: selectedClass.id,
      className: selectedClass.name,
      pool,
      picks: [],
      targetCount,
      rotation,
      currentWinner: winner,
      phase: "spinning",
      weights
    });
  }
  function handleSpinEnd() {
    if (!roundState || roundState.phase !== "spinning") return;
    const winner = roundState.currentWinner;
    const newPicks = [...roundState.picks, winner];
    const newPool = roundState.pool.filter(s => s.id !== winner.id);
    const finished = newPicks.length >= roundState.targetCount || newPool.length === 0;
    if (finished) {
      const savedId = saveOrUpdateDraw(roundState, newPicks);
      setRoundState({
        ...roundState,
        picks: newPicks,
        pool: newPool,
        phase: "done",
        savedRecordId: savedId
      });
    } else {
      setRoundState({
        ...roundState,
        picks: newPicks,
        pool: newPool,
        phase: "paused"
      });
    }
  }
  useEffect(() => {
    if (roundState && roundState.phase === "paused") {
      const t = setTimeout(() => {
        setRoundState(prev => {
          if (!prev || prev.phase !== "paused") return prev;
          const {
            winner,
            rotation
          } = pickNext(prev.pool, prev.rotation, prev.weights);
          return {
            ...prev,
            phase: "spinning",
            currentWinner: winner,
            rotation
          };
        });
      }, 850);
      return () => clearTimeout(t);
    }
  }, [roundState && roundState.phase]);
  function saveOrUpdateDraw(round, picks) {
    const studentNames = {};
    picks.forEach(p => studentNames[p.id] = p.name);
    if (round.savedRecordId) {
      setData(d => ({
        ...d,
        draws: d.draws.map(dr => dr.id === round.savedRecordId ? {
          ...dr,
          studentIds: picks.map(p => p.id),
          studentNames
        } : dr)
      }));
      return round.savedRecordId;
    }
    const id = uid();
    const record = {
      id,
      classId: round.classId,
      className: round.className,
      date: todayISO(),
      studentIds: picks.map(p => p.id),
      studentNames
    };
    setData(d => ({
      ...d,
      draws: [record, ...d.draws]
    }));
    return id;
  }
  function removeAndRespin(studentId) {
    if (!roundState) return;
    const remaining = roundState.picks.filter(p => p.id !== studentId);
    if (remaining.length === roundState.picks.length) return;
    if (roundState.pool.length === 0) {
      if (roundState.savedRecordId) saveOrUpdateDraw(roundState, remaining);
      setRoundState({
        ...roundState,
        picks: remaining
      });
      setToast("Élève retiré — aucun remplaçant disponible");
      return;
    }
    const {
      winner,
      rotation
    } = pickNext(roundState.pool, roundState.rotation, roundState.weights);
    setRoundState({
      ...roundState,
      picks: remaining,
      phase: "spinning",
      currentWinner: winner,
      rotation
    });
    setToast("Relance de la roue pour le remplacer…");
  }
  function resetRound() {
    setRoundState(null);
  }

  // ---- history edits ----
  function deleteDrawParticipation(drawId, studentId) {
    setData(d => ({
      ...d,
      draws: d.draws.map(dr => dr.id === drawId ? {
        ...dr,
        studentIds: dr.studentIds.filter(id => id !== studentId)
      } : dr).filter(dr => dr.studentIds.length > 0)
    }));
    setToast("Passage supprimé de l'historique");
  }

  // ---- backup ----
  function exportAllData() {
    const payload = {
      app: "tirage-au-sort",
      version: 1,
      exportedAt: todayISO(),
      data
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tirage-au-sort-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToast("Sauvegarde exportée");
  }
  function handleFileSelected(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const candidate = parsed && parsed.data ? parsed.data : parsed;
        if (!candidate || !Array.isArray(candidate.classes) || !Array.isArray(candidate.draws)) {
          setImportError("Ce fichier ne ressemble pas à une sauvegarde valide.");
          return;
        }
        setPendingImport({
          ...emptyData(),
          ...candidate,
          settings: {
            ...emptyData().settings,
            ...(candidate.settings || {})
          }
        });
      } catch (err) {
        setImportError("Impossible de lire ce fichier (format JSON invalide).");
      }
    };
    reader.readAsText(file);
  }

  // ---- roster export/import (names + classes only, for sharing with the other app) ----
  function exportRoster() {
    const payload = {
      app: "roster-export",
      version: 2,
      exportedAt: todayISO(),
      classes: data.classes.map(c => ({
        id: c.id,
        name: c.name,
        students: c.students.map(s => ({
          id: s.id,
          prenom: s.prenom || "",
          nom: s.nom || "",
          sexe: s.sexe || "",
          name: studentDisplayName(s)
        }))
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `liste-eleves-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToast("Liste des élèves exportée");
  }
  function handleRosterFileSelected(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        // Accept our format, Formul'Éclair format, or any {classes:[...]} structure
        const classesList = Array.isArray(parsed.classes) ? parsed.classes : null;
        if (!classesList || !classesList.every(c => typeof c.name === "string")) {
          setRosterImportError("Ce fichier ne ressemble pas à une liste d'élèves valide.");
          return;
        }
        setPendingRosterImport(classesList);
      } catch (err) {
        setRosterImportError("Impossible de lire ce fichier (format JSON invalide).");
      }
    };
    reader.readAsText(file);
  }
  function confirmRosterImport() {
    let addedClasses = 0;
    let addedStudents = 0;
    let replacedClasses = 0;
    setData(d => {
      const classes = d.classes.map(c => ({
        ...c,
        students: [...c.students]
      }));
      let totalStudents = classes.reduce((sum, c) => sum + c.students.length, 0);
      pendingRosterImport.forEach(incoming => {
        const incomingName = (incoming.name || "").trim();
        if (!incomingName) return;
        let target = classes.find(c => normalize(c.name) === normalize(incomingName));
        if (!target) {
          target = {
            id: incoming.id || uid(),
            name: incomingName,
            students: []
          };
          classes.push(target);
          addedClasses++;
        } else {
          replacedClasses++;
        }
        // Remplacement de la liste : on garde les identifiants des élèves déjà connus (historiques conservés)
        const previous = target.students;
        target.students = [];
        const otherIds = new Set();
        classes.forEach(c => {
          if (c !== target) c.students.forEach(st => otherIds.add(st.id));
        });
        (incoming.students || []).forEach(s => {
          let prenom = "",
            nom = "",
            sexe = "";
          if (typeof s === "string") {
            const parts = s.trim().split(" ");
            prenom = parts[0] || "";
            nom = parts.slice(1).join(" ") || "";
          } else if (s && (s.prenom !== undefined || s.nom !== undefined)) {
            prenom = (s.prenom || "").trim();
            nom = (s.nom || "").trim();
            sexe = s.sexe || "";
          } else if (s && s.name) {
            const parts = s.name.trim().split(" ");
            prenom = parts[0] || "";
            nom = parts.slice(1).join(" ") || "";
          }
          if (!prenom && !nom) return;
          const displayName = `${prenom} ${nom}`.trim();
          const exists = target.students.some(st => normalize(studentDisplayName(st)) === normalize(displayName));
          if (!exists) {
            const prev = previous.find(st => s && s.id && st.id === s.id || normalize(studentDisplayName(st)) === normalize(displayName));
            const id = prev ? prev.id : s && s.id && !otherIds.has(s.id) ? s.id : uid();
            otherIds.add(id);
            if (prev) {
              target.students.push({
                ...prev,
                prenom,
                nom,
                sexe
              });
            } else {
              target.students.push({
                id,
                prenom,
                nom,
                sexe,
                colorIndex: totalStudents % COLORS.length
              });
              totalStudents++;
              addedStudents++;
            }
          }
        });
      });
      classes.forEach(c => {
        c.students.sort((a, b) => studentLastName(a).localeCompare(studentLastName(b), "fr", {
          sensitivity: "base"
        }));
      });
      return {
        ...d,
        classes
      };
    });
    setPendingRosterImport(null);
    setToast(`Import terminé : ${addedClasses} classe(s) créée(s), ${replacedClasses} liste(s) remplacée(s)`);
  }
  const lastDraw = data.draws[0] || null;
  function selfNominate(studentId) {
    if (!selectedClass) return;
    const student = selectedClass.students.find(s => s.id === studentId);
    if (!student) return;
    const displayName = studentDisplayName(student);
    const record = {
      id: uid(),
      classId: selectedClass.id,
      className: selectedClass.name,
      date: todayISO(),
      studentIds: [student.id],
      studentNames: {
        [student.id]: displayName
      },
      selfNominated: true
    };
    setData(d => ({
      ...d,
      draws: [record, ...d.draws]
    }));
    setToast(`✋ ${displayName} s'est désigné(e)`);
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "capp" + (data.settings.theme === "light" ? " theme-light" : "")
  }, /*#__PURE__*/React.createElement("style", null, CSS), /*#__PURE__*/React.createElement("header", {
    className: "topbar"
  }, /*#__PURE__*/React.createElement("div", {
    className: "topbar-inner"
  }, /*#__PURE__*/React.createElement("div", {
    className: "brand"
  }, /*#__PURE__*/React.createElement("span", {
    className: "brand-mark"
  }, "🎡"), /*#__PURE__*/React.createElement("span", null, "Tirage au sort")))), /*#__PURE__*/React.createElement("main", {
    className: "content"
  }, tab === "roue" && /*#__PURE__*/React.createElement(RoueTab, {
    classes: data.classes,
    selectedClassId: selectedClassId,
    onSelectClass: setSelectedClassId,
    settings: data.settings,
    onUpdateSettings: updateSettings,
    eligibleStudents: eligibleStudents,
    excludedStudents: excludedStudents,
    allStudentsInClass: selectedClass ? selectedClass.students : [],
    onReintegrate: reintegrate,
    onSelfNominate: selfNominate,
    roundState: roundState,
    onStart: startDraw,
    onSpinEnd: handleSpinEnd,
    onReset: resetRound,
    onRemoveAndRespin: removeAndRespin,
    lastDraw: lastDraw
  }), tab === "classes" && /*#__PURE__*/React.createElement(ClassesTab, {
    data: data,
    draws: data.draws,
    onAddClass: addClass,
    onDuplicateClass: duplicateClass,
    onDeleteClass: id => setConfirmDeleteClass(id),
    onAddStudent: addStudent,
    onDeleteStudent: (classId, studentId, name) => setConfirmDeleteStudent({
      classId,
      studentId,
      name
    }),
    onUpdateStudent: updateStudent
  }), tab === "historique" && /*#__PURE__*/React.createElement(HistoriqueTab, {
    classes: data.classes,
    draws: data.draws,
    counts: allDrawCounts,
    onOpen: id => setHistoryFor(id)
  }), tab === "parametres" && /*#__PURE__*/React.createElement(ParametresTab, {
    settings: data.settings,
    onUpdate: updateSettings,
    onExportData: exportAllData,
    onImportClick: () => fileInputRef.current && fileInputRef.current.click(),
    onExportRoster: exportRoster,
    onImportRosterClick: () => rosterFileInputRef.current && rosterFileInputRef.current.click()
  })), /*#__PURE__*/React.createElement("input", {
    ref: fileInputRef,
    type: "file",
    accept: "application/json,.json",
    style: {
      display: "none"
    },
    onChange: handleFileSelected
  }), /*#__PURE__*/React.createElement("input", {
    ref: rosterFileInputRef,
    type: "file",
    accept: "application/json,.json",
    style: {
      display: "none"
    },
    onChange: handleRosterFileSelected
  }), /*#__PURE__*/React.createElement("nav", {
    className: "tabbar"
  }, [["roue", "Roue", "🎡"], ["classes", "Classes", "🏫"], ["historique", "Historique", "🕘"], ["parametres", "Réglages", "⚙️"]].map(([key, label, icon]) => /*#__PURE__*/React.createElement("button", {
    key: key,
    className: "tabbtn" + (tab === key ? " active" : ""),
    onClick: () => setTab(key)
  }, /*#__PURE__*/React.createElement("span", {
    className: "tabicon"
  }, icon), /*#__PURE__*/React.createElement("span", null, label)))), historyFor && /*#__PURE__*/React.createElement(StudentHistoryModal, {
    studentId: historyFor,
    allStudents: data.classes.flatMap(c => c.students.map(s => ({
      ...s,
      name: studentDisplayName(s),
      className: c.name
    }))),
    draws: data.draws.filter(dr => dr.studentIds.includes(historyFor)),
    onClose: () => setHistoryFor(null),
    onAskDelete: drawId => setDeleteDrawEntry({
      drawId,
      studentId: historyFor
    })
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!deleteDrawEntry,
    title: "Supprimer ce passage ?",
    message: "Cet élève sera retiré de ce tirage dans l'historique. Cette action est définitive.",
    confirmLabel: "Supprimer",
    danger: true,
    onCancel: () => setDeleteDrawEntry(null),
    onConfirm: () => {
      deleteDrawParticipation(deleteDrawEntry.drawId, deleteDrawEntry.studentId);
      setDeleteDrawEntry(null);
    }
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!confirmDeleteClass,
    title: "Supprimer la classe ?",
    message: "Tous les élèves de cette classe seront retirés. L'historique des tirages déjà effectués est conservé.",
    confirmLabel: "Supprimer",
    danger: true,
    onCancel: () => setConfirmDeleteClass(null),
    onConfirm: () => {
      deleteClass(confirmDeleteClass);
      setConfirmDeleteClass(null);
    }
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!confirmDeleteStudent,
    title: "Retirer cet élève ?",
    message: confirmDeleteStudent ? `${confirmDeleteStudent.name} sera retiré de la classe.` : "",
    confirmLabel: "Retirer",
    danger: true,
    onCancel: () => setConfirmDeleteStudent(null),
    onConfirm: () => {
      deleteStudent(confirmDeleteStudent.classId, confirmDeleteStudent.studentId);
      setConfirmDeleteStudent(null);
    }
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!pendingImport,
    title: "Remplacer les données actuelles ?",
    message: "L'import remplace toutes les classes, élèves et l'historique actuellement enregistrés sur cet appareil.",
    confirmLabel: "Importer et remplacer",
    danger: true,
    onCancel: () => setPendingImport(null),
    onConfirm: () => {
      setData(pendingImport);
      setPendingImport(null);
      setToast("Sauvegarde importée");
    }
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!importError,
    title: "Import impossible",
    message: importError || "",
    confirmLabel: "OK",
    hideCancel: true,
    onCancel: () => setImportError(null),
    onConfirm: () => setImportError(null)
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!pendingRosterImport,
    title: "Importer et remplacer les listes ?",
    message: "Une classe du fichier qui porte le même nom qu'une classe existante REMPLACE sa liste d'élèves (les élèves déjà connus gardent leur historique ; les historiques ne sont jamais supprimés). Les nouvelles classes sont créées.",
    confirmLabel: "Importer",
    onCancel: () => setPendingRosterImport(null),
    onConfirm: confirmRosterImport
  }), /*#__PURE__*/React.createElement(ConfirmModal, {
    open: !!rosterImportError,
    title: "Import impossible",
    message: rosterImportError || "",
    confirmLabel: "OK",
    hideCancel: true,
    onCancel: () => setRosterImportError(null),
    onConfirm: () => setRosterImportError(null)
  }), toast && /*#__PURE__*/React.createElement("div", {
    className: "toast"
  }, toast));
}

// ---------- Roue Tab ----------
function RoueTab({
  classes,
  selectedClassId,
  onSelectClass,
  settings,
  onUpdateSettings,
  eligibleStudents,
  excludedStudents,
  allStudentsInClass,
  onReintegrate,
  onSelfNominate,
  roundState,
  onStart,
  onSpinEnd,
  onReset,
  onRemoveAndRespin,
  lastDraw
}) {
  const [showSelfNominate, setShowSelfNominate] = useState(false);
  const inRound = !!roundState;
  const wheelPool = inRound ? roundState.pool : eligibleStudents;
  const spinning = inRound && roundState.phase === "spinning";
  if (classes.length === 0) {
    return /*#__PURE__*/React.createElement("div", {
      className: "empty"
    }, /*#__PURE__*/React.createElement("div", {
      className: "empty-mark"
    }, "🏫"), /*#__PURE__*/React.createElement("h2", null, "Crée une classe pour commencer"), /*#__PURE__*/React.createElement("p", null, "Va dans l'onglet Classes pour ajouter une classe et des élèves."));
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "list"
  }, /*#__PURE__*/React.createElement("div", {
    className: "class-selector"
  }, classes.map(c => /*#__PURE__*/React.createElement("button", {
    key: c.id,
    className: "class-chip" + (c.id === selectedClassId ? " selected" : ""),
    onClick: () => !inRound && onSelectClass(c.id)
  }, c.name))), /*#__PURE__*/React.createElement("div", {
    className: "wheel-area"
  }, /*#__PURE__*/React.createElement(Wheel, {
    pool: wheelPool.length ? wheelPool : [{
      id: "x",
      name: "—"
    }],
    rotation: inRound ? roundState.rotation : 0,
    spinning: spinning,
    onTransitionEnd: onSpinEnd,
    size: 290,
    duration: settings.spinDuration ? Number(settings.spinDuration) : 3.6
  })), !inRound && /*#__PURE__*/React.createElement("div", {
    className: "draw-controls"
  }, /*#__PURE__*/React.createElement("label", {
    className: "draw-count-label"
  }, "Nombre à tirer", /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    className: "input small",
    value: settings.drawCount,
    onChange: e => onUpdateSettings({
      drawCount: Math.max(1, Number(e.target.value) || 1)
    })
  })), /*#__PURE__*/React.createElement("button", {
    className: "act spin-btn",
    onClick: onStart,
    disabled: eligibleStudents.length === 0
  }, "🎡 Lancer le tirage")), !inRound && allStudentsInClass.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "excluded-card"
  }, /*#__PURE__*/React.createElement("button", {
    className: "class-head-toggle",
    style: {
      width: "100%",
      background: "none",
      border: "none",
      padding: "0 0 4px",
      cursor: "pointer"
    },
    onClick: () => setShowSelfNominate(v => !v)
  }, /*#__PURE__*/React.createElement("span", {
    className: "class-head-title"
  }, /*#__PURE__*/React.createElement("span", {
    className: "chevron"
  }, showSelfNominate ? "▾" : "▸"), /*#__PURE__*/React.createElement("h3", {
    style: {
      margin: 0,
      fontSize: 15
    }
  }, "✋ Désignation volontaire"))), showSelfNominate && /*#__PURE__*/React.createElement("div", {
    style: {
      marginTop: 8
    }
  }, allStudentsInClass.map(s => /*#__PURE__*/React.createElement("div", {
    key: s.id,
    className: "excluded-row"
  }, /*#__PURE__*/React.createElement("div", {
    className: "p-name"
  }, studentDisplayNameReversed(s)), /*#__PURE__*/React.createElement("button", {
    className: "act act-gold",
    style: {
      fontSize: 12,
      padding: "6px 12px"
    },
    onClick: () => {
      onSelfNominate(s.id);
      setShowSelfNominate(false);
    }
  }, "Je me désigne"))))), inRound && roundState.phase !== "done" && /*#__PURE__*/React.createElement("div", {
    className: "round-progress"
  }, /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      textAlign: "center",
      marginBottom: roundState.picks.length ? 8 : 0
    }
  }, "Tirage ", roundState.picks.length + 1, " / ", roundState.targetCount), roundState.picks.length > 0 && /*#__PURE__*/React.createElement("ul", {
    className: "picks-list"
  }, roundState.picks.map(p => /*#__PURE__*/React.createElement("li", {
    key: p.id
  }, /*#__PURE__*/React.createElement("span", {
    className: "pick-dot",
    style: {
      background: colorForStudent(p)
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "pick-name"
  }, studentDisplayNameReversed(p)), /*#__PURE__*/React.createElement("button", {
    className: "link-danger",
    onClick: () => onRemoveAndRespin(p.id)
  }, "Absent → remplacer"))))), inRound && roundState.phase === "done" && /*#__PURE__*/React.createElement("div", {
    className: "round-result"
  }, /*#__PURE__*/React.createElement("h3", null, "Résultat du tirage"), /*#__PURE__*/React.createElement("ul", {
    className: "picks-list"
  }, roundState.picks.map(p => /*#__PURE__*/React.createElement("li", {
    key: p.id
  }, /*#__PURE__*/React.createElement("span", {
    className: "pick-dot",
    style: {
      background: colorForStudent(p)
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "pick-name result-name"
  }, studentDisplayNameReversed(p)), /*#__PURE__*/React.createElement("button", {
    className: "link-danger",
    onClick: () => onRemoveAndRespin(p.id)
  }, "Absent → remplacer")))), /*#__PURE__*/React.createElement("button", {
    className: "act act-gold",
    onClick: onReset
  }, "Terminer")), !inRound && lastDraw && /*#__PURE__*/React.createElement("div", {
    className: "last-draw-banner"
  }, /*#__PURE__*/React.createElement("strong", null, "Dernier tirage"), " — ", lastDraw.className, " · ", fmtDateTime(lastDraw.date), /*#__PURE__*/React.createElement("div", {
    className: "last-draw-names"
  }, Object.values(lastDraw.studentNames).map(reverseName).join(", "))), !inRound && excludedStudents.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "excluded-card"
  }, /*#__PURE__*/React.createElement("h3", null, "Non tirables actuellement"), excludedStudents.map(s => /*#__PURE__*/React.createElement("div", {
    key: s.id,
    className: "excluded-row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "p-name"
  }, studentDisplayNameReversed(s)), /*#__PURE__*/React.createElement("div", {
    className: "p-meta"
  }, s.exclusion.reason === "cooldown" ? `Délai restant : ${remainingLabel(s.exclusion.until)}` : `Nombre maximal de tirages atteint (${s.exclusion.count})`)), /*#__PURE__*/React.createElement("button", {
    className: "act act-gold",
    onClick: () => onReintegrate(s.id)
  }, "Réintégrer")))));
}

// ---------- Classes Tab ----------
function ClassesTab({
  data,
  onDuplicateClass,
  draws,
  onAddClass,
  onDeleteClass,
  onAddStudent,
  onDeleteStudent,
  onUpdateStudent
}) {
  const [newClass, setNewClass] = useState("");
  const [dupFor, setDupFor] = useState(null);
  const [dupName, setDupName] = useState("");
  const [newStudent, setNewStudent] = useState({});
  const [expanded, setExpanded] = useState({});
  const [showRecent, setShowRecent] = useState({});
  const [editingStudent, setEditingStudent] = useState(null);
  const [editDraft, setEditDraft] = useState({
    prenom: "",
    nom: "",
    sexe: ""
  });
  function toggle(classId) {
    setExpanded(e => ({
      ...e,
      [classId]: !e[classId]
    }));
  }
  function toggleRecent(classId) {
    setShowRecent(e => ({
      ...e,
      [classId]: !e[classId]
    }));
  }
  function ns(classId) {
    return newStudent[classId] || {
      prenom: "",
      nom: "",
      sexe: ""
    };
  }
  function setNS(classId, patch) {
    setNewStudent(n => ({
      ...n,
      [classId]: {
        ...ns(classId),
        ...patch
      }
    }));
  }
  function startEdit(s) {
    setEditingStudent(s.id);
    setEditDraft({
      prenom: s.prenom || "",
      nom: s.nom || "",
      sexe: s.sexe || ""
    });
  }
  function cancelEdit() {
    setEditingStudent(null);
  }
  function saveEdit(classId, studentId) {
    onUpdateStudent(classId, studentId, {
      prenom: editDraft.prenom.trim(),
      nom: editDraft.nom.trim(),
      sexe: editDraft.sexe
    });
    setEditingStudent(null);
  }
  function getRecentDraws(classId) {
    const entries = [];
    const drawsSorted = [...draws].sort((a, b) => new Date(b.date) - new Date(a.date));
    for (const dr of drawsSorted) {
      if (dr.classId !== classId) continue;
      for (const sid of dr.studentIds) {
        const name = dr.studentNames[sid];
        if (name) entries.push({
          name,
          date: dr.date,
          selfNominated: dr.selfNominated && dr.studentIds.length === 1
        });
      }
      if (entries.length >= 10) break;
    }
    return entries.slice(0, 10);
  }
  return /*#__PURE__*/React.createElement("div", {
    className: "list"
  }, /*#__PURE__*/React.createElement("h1", {
    className: "page-title"
  }, "Classes"), /*#__PURE__*/React.createElement("div", {
    className: "inline-form"
  }, /*#__PURE__*/React.createElement("input", {
    placeholder: "Nom de la classe (ex: 5°A)",
    value: newClass,
    onChange: e => setNewClass(e.target.value),
    className: "input"
  }), /*#__PURE__*/React.createElement("button", {
    className: "act act-ok",
    onClick: () => {
      onAddClass(newClass);
      setNewClass("");
    }
  }, "+ Classe")), data.classes.length === 0 && /*#__PURE__*/React.createElement("p", {
    className: "page-sub"
  }, "Créez votre première classe ci-dessus."), data.classes.map(c => {
    const isOpen = !!expanded[c.id];
    const isRecentOpen = !!showRecent[c.id];
    const recent = getRecentDraws(c.id);
    return /*#__PURE__*/React.createElement("div", {
      key: c.id,
      className: "class-card"
    }, /*#__PURE__*/React.createElement("button", {
      className: "class-head-toggle",
      onClick: () => toggle(c.id)
    }, /*#__PURE__*/React.createElement("span", {
      className: "class-head-title"
    }, /*#__PURE__*/React.createElement("span", {
      className: "chevron"
    }, isOpen ? "▾" : "▸"), /*#__PURE__*/React.createElement("h3", null, c.name)), /*#__PURE__*/React.createElement("span", {
      className: "class-count"
    }, c.students.length, " élève", c.students.length > 1 ? "s" : "")), isOpen && /*#__PURE__*/React.createElement("div", {
      className: "class-body"
    }, /*#__PURE__*/React.createElement("div", {
      className: "class-body-actions"
    }, /*#__PURE__*/React.createElement("button", {
      className: "link-action",
      onClick: () => {
        setDupFor(dupFor === c.id ? null : c.id);
        setDupName(c.name + " (copie)");
      }
    }, "Dupliquer la classe"), /*#__PURE__*/React.createElement("button", {
      className: "link-danger",
      onClick: () => onDeleteClass(c.id)
    }, "Supprimer la classe")), dupFor === c.id && /*#__PURE__*/React.createElement("div", {
      className: "student-edit-form"
    }, /*#__PURE__*/React.createElement("p", {
      className: "page-sub",
      style: {
        margin: "0 0 8px"
      }
    }, "Copie la liste d'élèves sous un autre nom (ex : « 4°B SNT »). L'historique n'est pas copié."), /*#__PURE__*/React.createElement("div", {
      className: "student-add-row2"
    }, /*#__PURE__*/React.createElement("input", {
      className: "input",
      value: dupName,
      onChange: e => setDupName(e.target.value)
    }), /*#__PURE__*/React.createElement("button", {
      className: "act act-ok",
      onClick: () => {
        if (onDuplicateClass(c.id, dupName)) setDupFor(null);
      }
    }, "Dupliquer"), /*#__PURE__*/React.createElement("button", {
      className: "act act-warn",
      onClick: () => setDupFor(null)
    }, "Annuler"))), c.students.map(s => {
      const displayName = studentDisplayName(s);
      const isEditing = editingStudent === s.id;
      if (isEditing) {
        return /*#__PURE__*/React.createElement("div", {
          key: s.id,
          className: "student-edit-form"
        }, /*#__PURE__*/React.createElement("div", {
          className: "student-add-row1"
        }, /*#__PURE__*/React.createElement("input", {
          className: "input",
          placeholder: "Prénom",
          value: editDraft.prenom,
          onChange: e => setEditDraft(d => ({
            ...d,
            prenom: e.target.value
          }))
        }), /*#__PURE__*/React.createElement("select", {
          className: "input sexe-select",
          value: editDraft.sexe,
          onChange: e => setEditDraft(d => ({
            ...d,
            sexe: e.target.value
          }))
        }, /*#__PURE__*/React.createElement("option", {
          value: ""
        }, "—"), /*#__PURE__*/React.createElement("option", {
          value: "M"
        }, "M"), /*#__PURE__*/React.createElement("option", {
          value: "F"
        }, "F"))), /*#__PURE__*/React.createElement("div", {
          className: "student-add-row2"
        }, /*#__PURE__*/React.createElement("input", {
          className: "input",
          placeholder: "Nom",
          value: editDraft.nom,
          onChange: e => setEditDraft(d => ({
            ...d,
            nom: e.target.value
          }))
        }), /*#__PURE__*/React.createElement("button", {
          className: "act act-ok",
          onClick: () => saveEdit(c.id, s.id)
        }, "✓ OK"), /*#__PURE__*/React.createElement("button", {
          className: "act act-gold",
          onClick: cancelEdit
        }, "Annuler")));
      }
      return /*#__PURE__*/React.createElement("div", {
        key: s.id,
        className: "student-row"
      }, /*#__PURE__*/React.createElement("span", {
        className: "student-name"
      }, /*#__PURE__*/React.createElement("span", {
        className: "pick-dot",
        style: {
          background: colorForStudent(s)
        }
      }), displayName, s.sexe && /*#__PURE__*/React.createElement("span", {
        className: "sexe-badge"
      }, s.sexe)), /*#__PURE__*/React.createElement("button", {
        className: "icon-btn",
        onClick: () => startEdit(s)
      }, "✎"), /*#__PURE__*/React.createElement("button", {
        className: "icon-btn",
        onClick: () => onDeleteStudent(c.id, s.id, displayName)
      }, "✕"));
    }), /*#__PURE__*/React.createElement("div", {
      className: "student-add-form"
    }, /*#__PURE__*/React.createElement("div", {
      className: "student-add-row1"
    }, /*#__PURE__*/React.createElement("input", {
      className: "input",
      placeholder: "Prénom",
      value: ns(c.id).prenom,
      onChange: e => setNS(c.id, {
        prenom: e.target.value
      })
    }), /*#__PURE__*/React.createElement("select", {
      className: "input sexe-select",
      value: ns(c.id).sexe,
      onChange: e => setNS(c.id, {
        sexe: e.target.value
      })
    }, /*#__PURE__*/React.createElement("option", {
      value: ""
    }, "—"), /*#__PURE__*/React.createElement("option", {
      value: "M"
    }, "M"), /*#__PURE__*/React.createElement("option", {
      value: "F"
    }, "F"))), /*#__PURE__*/React.createElement("div", {
      className: "student-add-row2"
    }, /*#__PURE__*/React.createElement("input", {
      className: "input",
      placeholder: "Nom",
      value: ns(c.id).nom,
      onChange: e => setNS(c.id, {
        nom: e.target.value
      })
    }), /*#__PURE__*/React.createElement("button", {
      className: "act act-ok",
      onClick: () => {
        const {
          prenom,
          nom,
          sexe
        } = ns(c.id);
        onAddStudent(c.id, prenom, nom, sexe);
        setNewStudent(n => ({
          ...n,
          [c.id]: {
            prenom: "",
            nom: "",
            sexe: ""
          }
        }));
      }
    }, "+ Élève"))), /*#__PURE__*/React.createElement("div", {
      style: {
        marginTop: 12,
        borderTop: "1px dashed var(--rule)",
        paddingTop: 10
      }
    }, /*#__PURE__*/React.createElement("button", {
      className: "class-head-toggle",
      style: {
        padding: "0 0 6px",
        width: "100%",
        background: "none",
        border: "none",
        cursor: "pointer"
      },
      onClick: () => toggleRecent(c.id)
    }, /*#__PURE__*/React.createElement("span", {
      className: "class-head-title"
    }, /*#__PURE__*/React.createElement("span", {
      className: "chevron"
    }, isRecentOpen ? "▾" : "▸"), /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 13.5,
        fontWeight: 700,
        color: "var(--text)"
      }
    }, "🕘 10 derniers tirés")), /*#__PURE__*/React.createElement("span", {
      className: "class-count"
    }, recent.length, " enregistré", recent.length > 1 ? "s" : "")), isRecentOpen && (recent.length === 0 ? /*#__PURE__*/React.createElement("p", {
      className: "page-sub",
      style: {
        margin: "4px 0 0"
      }
    }, "Aucun tirage pour cette classe.") : recent.map((e, i) => /*#__PURE__*/React.createElement("div", {
      key: i,
      className: "student-row",
      style: {
        padding: "6px 0"
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        display: "flex",
        alignItems: "center",
        gap: 6
      }
    }, /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 12,
        color: "var(--text-faint)",
        width: 18,
        flexShrink: 0
      }
    }, i + 1, "."), /*#__PURE__*/React.createElement("span", {
      className: "p-name",
      style: {
        fontSize: 14
      }
    }, reverseName(e.name)), e.selfNominated && /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 11,
        color: "var(--gold)",
        marginLeft: 2
      }
    }, "✋")), /*#__PURE__*/React.createElement("span", {
      className: "p-meta"
    }, fmtDate(e.date))))))));
  }));
}

// ---------- Historique Tab ----------
function HistoriqueTab({
  classes,
  draws,
  counts,
  onOpen
}) {
  const allStudents = classes.flatMap(c => c.students.map(s => ({
    ...s,
    name: studentDisplayName(s),
    className: c.name
  })));
  const [query, setQuery] = useState("");
  const ranked = allStudents.map(s => ({
    ...s,
    count: counts[s.id] || 0
  })).filter(s => s.count > 0).sort((a, b) => {
    const c = a.className.localeCompare(b.className, "fr");
    if (c !== 0) return c;
    return studentLastName(a).localeCompare(studentLastName(b), "fr");
  });
  const filtered = query.trim() ? ranked.filter(s => s.name.toLowerCase().includes(query.trim().toLowerCase())) : ranked;
  if (draws.length === 0) {
    return /*#__PURE__*/React.createElement("div", {
      className: "empty"
    }, /*#__PURE__*/React.createElement("div", {
      className: "empty-mark"
    }, "🕘"), /*#__PURE__*/React.createElement("h2", null, "Pas encore d'historique"), /*#__PURE__*/React.createElement("p", null, "Les tirages effectués apparaîtront ici."));
  }
  let lastClass = null;
  return /*#__PURE__*/React.createElement("div", {
    className: "list"
  }, /*#__PURE__*/React.createElement("h1", {
    className: "page-title"
  }, "Historique"), /*#__PURE__*/React.createElement("input", {
    className: "input search-input",
    placeholder: "Rechercher un élève…",
    value: query,
    onChange: e => setQuery(e.target.value)
  }), filtered.map(s => {
    const showHeader = s.className !== lastClass;
    lastClass = s.className;
    return /*#__PURE__*/React.createElement(React.Fragment, {
      key: s.id
    }, showHeader && /*#__PURE__*/React.createElement("div", {
      className: "class-section-header"
    }, s.className), /*#__PURE__*/React.createElement("button", {
      className: "history-row",
      onClick: () => onOpen(s.id)
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      className: "p-name"
    }, studentDisplayNameReversed(s)), /*#__PURE__*/React.createElement("div", {
      className: "p-meta"
    }, s.className)), /*#__PURE__*/React.createElement("div", {
      className: "history-stats"
    }, /*#__PURE__*/React.createElement("span", null, s.count, " tirage", s.count > 1 ? "s" : ""))));
  }));
}
function StudentHistoryModal({
  studentId,
  allStudents,
  draws,
  onClose,
  onAskDelete
}) {
  const student = allStudents.find(s => s.id === studentId);
  if (!student) return null;
  const sorted = [...draws].sort((a, b) => new Date(b.date) - new Date(a.date));
  return /*#__PURE__*/React.createElement("div", {
    style: overlayStyle
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      ...cardStyle,
      maxHeight: "80vh",
      overflowY: "auto"
    }
  }, /*#__PURE__*/React.createElement("h3", {
    style: {
      fontFamily: "var(--font-display)",
      fontSize: 20,
      margin: "0 0 2px",
      color: "var(--text)"
    }
  }, student.name), /*#__PURE__*/React.createElement("p", {
    style: {
      color: "var(--text-soft)",
      fontSize: 13,
      margin: "0 0 16px"
    }
  }, student.className, " · ", sorted.length, " tirage", sorted.length > 1 ? "s" : ""), sorted.map(dr => {
    const isSelf = dr.selfNominated && dr.studentIds.length === 1;
    return /*#__PURE__*/React.createElement("div", {
      key: dr.id,
      className: "history-detail-row"
    }, /*#__PURE__*/React.createElement("div", {
      style: {
        fontWeight: 600,
        color: "var(--text)"
      }
    }, fmtDateTime(dr.date), isSelf && /*#__PURE__*/React.createElement("span", {
      style: {
        fontSize: 12,
        color: "var(--gold)",
        marginLeft: 8
      }
    }, "✋ Désignation volontaire")), /*#__PURE__*/React.createElement("button", {
      className: "link-danger",
      onClick: () => onAskDelete(dr.id)
    }, "Supprimer"));
  }), /*#__PURE__*/React.createElement("div", {
    style: {
      display: "flex",
      justifyContent: "flex-end",
      marginTop: 16
    }
  }, /*#__PURE__*/React.createElement("button", {
    onClick: onClose,
    style: btnPrimary
  }, "Fermer"))));
}

// ---------- Parametres Tab ----------
function ParametresTab({
  settings,
  onUpdate,
  onExportData,
  onImportClick,
  onExportRoster,
  onImportRosterClick
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "list"
  }, /*#__PURE__*/React.createElement("h1", {
    className: "page-title"
  }, "Réglages"), /*#__PURE__*/React.createElement("div", {
    className: "settings-card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "settings-row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, "Apparence"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "2px 0 0"
    }
  }, "Fond sombre (par défaut) ou clair, selon ce qui se voit le mieux."))), /*#__PURE__*/React.createElement("div", {
    className: "theme-toggle"
  }, /*#__PURE__*/React.createElement("button", {
    className: "theme-btn" + (settings.theme !== "light" ? " selected" : ""),
    onClick: () => onUpdate({
      theme: "dark"
    })
  }, "🌙 Sombre"), /*#__PURE__*/React.createElement("button", {
    className: "theme-btn" + (settings.theme === "light" ? " selected" : ""),
    onClick: () => onUpdate({
      theme: "light"
    })
  }, "☀️ Clair"))), /*#__PURE__*/React.createElement("div", {
    className: "settings-card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "settings-row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, "Durée du tirage"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "2px 0 0"
    }
  }, "Temps avant que la roue ne s'arrête, en secondes. Laisser vide pour la valeur par défaut (3,6 s)."))), /*#__PURE__*/React.createElement("div", {
    className: "inline-form small",
    style: {
      marginTop: 8
    }
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "0.5",
    step: "0.1",
    className: "input small",
    placeholder: "3,6",
    value: settings.spinDuration || "",
    onChange: e => onUpdate({
      spinDuration: e.target.value
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "page-sub",
    style: {
      alignSelf: "center",
      margin: 0
    }
  }, "secondes"))), /*#__PURE__*/React.createElement("div", {
    className: "settings-card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "settings-row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, "Délai avant de pouvoir être retiré à nouveau"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "2px 0 0"
    }
  }, "Un élève tiré au sort ne sera plus tirable pendant cette durée.")), /*#__PURE__*/React.createElement("label", {
    className: "switch"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    checked: settings.cooldownEnabled,
    onChange: e => onUpdate({
      cooldownEnabled: e.target.checked
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "slider"
  }))), settings.cooldownEnabled && /*#__PURE__*/React.createElement("div", {
    className: "inline-form small"
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    className: "input small",
    value: settings.cooldownAmount,
    onChange: e => onUpdate({
      cooldownAmount: Math.max(1, Number(e.target.value) || 1)
    })
  }), /*#__PURE__*/React.createElement("select", {
    className: "input",
    value: settings.cooldownUnit,
    onChange: e => onUpdate({
      cooldownUnit: e.target.value
    })
  }, /*#__PURE__*/React.createElement("option", {
    value: "hours"
  }, "Heures"), /*#__PURE__*/React.createElement("option", {
    value: "days"
  }, "Jours"), /*#__PURE__*/React.createElement("option", {
    value: "weeks"
  }, "Semaines"), /*#__PURE__*/React.createElement("option", {
    value: "months"
  }, "Mois")))), /*#__PURE__*/React.createElement("div", {
    className: "settings-card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "settings-row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, "Nombre maximal de tirages"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "2px 0 0"
    }
  }, "Au-delà, l'élève n'est plus tirable jusqu'à réintégration manuelle.")), /*#__PURE__*/React.createElement("label", {
    className: "switch"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    checked: settings.maxDrawsEnabled,
    onChange: e => onUpdate({
      maxDrawsEnabled: e.target.checked
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "slider"
  }))), settings.maxDrawsEnabled && /*#__PURE__*/React.createElement("div", {
    className: "inline-form small"
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    className: "input small",
    value: settings.maxDraws,
    onChange: e => onUpdate({
      maxDraws: Math.max(1, Number(e.target.value) || 1)
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "page-sub",
    style: {
      alignSelf: "center"
    }
  }, "fois"))), /*#__PURE__*/React.createElement("div", {
    className: "settings-card"
  }, /*#__PURE__*/React.createElement("div", {
    className: "settings-row"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("strong", null, "Tirage équilibré"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "2px 0 0"
    }
  }, "Favorise légèrement les élèves les moins souvent interrogés.")), /*#__PURE__*/React.createElement("label", {
    className: "switch"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    checked: settings.weighted,
    onChange: e => onUpdate({
      weighted: e.target.checked
    })
  }), /*#__PURE__*/React.createElement("span", {
    className: "slider"
  })))), /*#__PURE__*/React.createElement("div", {
    className: "backup-card"
  }, /*#__PURE__*/React.createElement("h3", null, "Classes & élèves"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "0 0 12px"
    }
  }, "Exporte uniquement les noms des classes et des élèves (sans l'historique des tirages), pour les importer dans l'application Carnet de punitions — ou inversement."), /*#__PURE__*/React.createElement("div", {
    className: "backup-actions"
  }, /*#__PURE__*/React.createElement("button", {
    className: "act act-ok",
    onClick: onExportRoster
  }, "⇩ Exporter classes & élèves"), /*#__PURE__*/React.createElement("button", {
    className: "act act-gold",
    onClick: onImportRosterClick
  }, "⇧ Importer classes & élèves"))), /*#__PURE__*/React.createElement("div", {
    className: "backup-card"
  }, /*#__PURE__*/React.createElement("h3", null, "Sauvegarde des données"), /*#__PURE__*/React.createElement("p", {
    className: "page-sub",
    style: {
      margin: "0 0 12px"
    }
  }, "Les données restent sur cet appareil uniquement. Exporte un fichier de sauvegarde de temps en temps pour pouvoir les récupérer en cas de changement d'appareil ou de problème."), /*#__PURE__*/React.createElement("div", {
    className: "backup-actions"
  }, /*#__PURE__*/React.createElement("button", {
    className: "act act-ok",
    onClick: onExportData
  }, "⇩ Exporter une sauvegarde"), /*#__PURE__*/React.createElement("button", {
    className: "act act-gold",
    onClick: onImportClick
  }, "⇧ Importer une sauvegarde"))));
}

// ---------- Styles ----------
const CSS = `
:root {
  --bg: #0B0E1B;
  --panel: #161A2E;
  --panel-2: #1D2238;
  --rule: #2B3050;
  --text: #F4F6FF;
  --text-soft: #9AA3C7;
  --text-faint: #6B7398;
  --accent1: #7C5CFC;
  --accent2: #FF5C8A;
  --gold: #FFC857;
  --ok-green: #27C9A4;
  --danger: #FF5C7A;
  --font-display: Georgia, 'Iowan Old Style', serif;
  --font-body: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
}
.capp.theme-light {
  --bg: #F4F5FB;
  --panel: #FFFFFF;
  --panel-2: #F0F1F9;
  --rule: #E0E2F0;
  --text: #1B1F33;
  --text-soft: #5B6280;
  --text-faint: #9098B5;
  --accent1: #6C4FE0;
  --accent2: #E0457A;
  --gold: #B9790A;
  --ok-green: #1E9C7E;
  --danger: #E0354F;
}
html, body { margin: 0; padding: 0; width: 100%; height: 100%; }
#root { width: 100%; min-height: 100vh; }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
.capp { width: 100%; min-height: 100vh; background: var(--bg); color: var(--text); font-family: var(--font-body); display: flex; flex-direction: column; }
.topbar { padding: env(safe-area-inset-top) 0 0; background: var(--bg); border-bottom: 1px solid var(--rule); }
.topbar-inner { padding: 14px 20px 16px; }
.brand { color: var(--text); font-family: var(--font-display); font-size: 22px; font-weight: 700; display:flex; align-items:center; gap:8px; }
.content { flex: 1; padding: 18px 16px 110px; max-width: 640px; margin: 0 auto; width: 100%; }
.page-title { font-family: var(--font-display); font-size: 26px; margin: 4px 0 2px; color: var(--text); }
.page-sub { color: var(--text-soft); font-size: 13.5px; margin: 0 0 16px; }

.tabbar { position: fixed; bottom: 0; left: 0; right: 0; display: flex; background: var(--bg); border-top: 1px solid var(--rule); padding-bottom: env(safe-area-inset-bottom); z-index: 50; }
.tabbtn { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; background: none; border: none; padding: 9px 0 7px; color: var(--text-faint); font-size: 11px; cursor: pointer; }
.tabicon { font-size: 19px; }
.tabbtn.active { color: var(--accent1); }

.list { display: flex; flex-direction: column; gap: 12px; }
.class-section-header { font-family: var(--font-display); font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-soft); margin: 6px 2px -2px; }
.class-section-header:first-child { margin-top: 0; }
.empty { text-align: center; padding: 60px 20px; color: var(--text-soft); }
.empty-mark { font-size: 40px; margin-bottom: 8px; }
.empty h2 { font-family: var(--font-display); color: var(--text); margin: 0 0 6px; }

.class-selector { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.class-chip { border: 1px solid var(--rule); background: var(--panel); border-radius: 20px; padding: 7px 16px; font-size: 13.5px; cursor: pointer; color: var(--text-soft); }
.class-chip.selected { background: var(--accent1); color: #fff; border-color: var(--accent1); }

.wheel-area { display: flex; justify-content: center; padding: 10px 0; }
.wheel-wrap { position: relative; filter: drop-shadow(0 0 28px rgba(124,92,252,0.25)); }
.wheel-disc { border-radius: 50%; position: relative; overflow: hidden; border: 6px solid var(--panel-2); box-shadow: 0 8px 30px rgba(0,0,0,0.5); }
.wheel-pointer { position: absolute; top: -16px; left: 50%; transform: translateX(-50%); font-size: 28px; color: var(--gold); z-index: 5; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.5)); }
.wheel-hub { position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); background: var(--panel); border: 3px solid var(--panel-2); border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 18px; z-index: 4; }
.wheel-label { position: absolute; top: 50%; left: 50%; height: 2px; transform-origin: 0 0; display: flex; align-items: center; }
.wheel-label span { display: inline-block; color: #fff; font-weight: 800; text-shadow: 0 1px 3px rgba(0,0,0,0.55); -webkit-text-stroke: 0.5px rgba(0,0,0,0.35); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }

.draw-controls { display: flex; gap: 10px; align-items: center; justify-content: center; flex-wrap: wrap; }
.draw-count-label { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--text-soft); }
.spin-btn { font-size: 16px; padding: 14px 22px; width: 100%; max-width: 420px; margin: 0 auto; background: linear-gradient(90deg, var(--accent1), var(--accent2)); color: #fff; box-shadow: 0 6px 20px rgba(124,92,252,0.35); }

.round-progress { background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; padding: 14px; }
.round-result { background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; padding: 16px; text-align: center; }
.round-result h3 { font-family: var(--font-display); margin: 0 0 10px; color: var(--text); }
.picks-list { list-style: none; padding: 0; margin: 0 0 14px; display: flex; flex-direction: column; gap: 8px; }
.picks-list li { display: flex; align-items: center; gap: 8px; background: var(--panel-2); border-radius: 10px; padding: 8px 10px; }
.pick-dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; box-shadow: 0 0 0 2px rgba(255,255,255,0.15); }
.pick-name { flex: 1; font-weight: 700; font-size: 14px; color: var(--text); text-align: left; }
.result-name { font-size: 17px; font-family: var(--font-display); color: var(--gold); }

.last-draw-banner { background: var(--panel); border: 1px solid var(--rule); border-radius: 12px; padding: 12px 14px; font-size: 13.5px; color: var(--text); }
.last-draw-names { color: var(--text-soft); margin-top: 2px; }

.excluded-card { background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; padding: 14px; }
.excluded-card h3 { font-family: var(--font-display); margin: 0 0 8px; font-size: 16px; color: var(--text); }
.excluded-row { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px dashed var(--rule); gap: 10px; }
.excluded-row:last-child { border-bottom: none; }

.inline-form { display: flex; gap: 8px; margin-bottom: 14px; }
.inline-form.small { margin-top: 10px; margin-bottom: 0; }
.input { flex: 1; border: 1px solid var(--rule); border-radius: 9px; padding: 10px 12px; font-size: 14px; background: var(--panel-2); color: var(--text); font-family: var(--font-body); }
.input.small { flex: 0 0 80px; }

.class-card { background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; overflow: hidden; }
.class-head-toggle { width: 100%; background: none; border: none; padding: 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; text-align: left; }
.class-head-title { display: flex; align-items: center; gap: 8px; }
.class-head-title h3 { font-family: var(--font-display); margin: 0; font-size: 18px; color: var(--text); }
.chevron { color: var(--text-faint); font-size: 13px; width: 12px; flex-shrink: 0; }
.class-count { font-size: 12px; color: var(--text-soft); white-space: nowrap; }
.class-body { padding: 0 14px 14px; border-top: 1px solid var(--rule); }
.class-body-actions { display: flex; justify-content: space-between; align-items: center; padding: 10px 0 2px; }
.link-action { background: none; border: none; color: inherit; text-decoration: underline; font-size: 14px; min-height: 44px; padding: 0 4px; cursor: pointer; font-family: inherit; opacity: .85; }
.student-row { display: flex; align-items: center; justify-content: space-between; padding: 7px 0; border-bottom: 1px dashed var(--rule); }
.student-row:last-of-type { border-bottom: none; }
.student-name { font-size: 14.5px; color: var(--text); display: flex; align-items: center; gap: 8px; }
.student-add-form { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.student-edit-form { padding: 8px 0; display: flex; flex-direction: column; gap: 6px; }
.student-add-row1 { display: flex; gap: 6px; }
.student-add-row2 { display: flex; gap: 6px; }
.student-add-row1 .input, .student-add-row2 .input { flex: 1; }
.sexe-badge { display: inline-block; font-size: 10px; font-weight: 700; color: var(--text-soft); border: 1px solid var(--rule); border-radius: 4px; padding: 1px 5px; margin-left: 4px; vertical-align: middle; }
.sexe-select { flex: 0 0 60px !important; width: 60px; min-width: 60px; max-width: 60px; text-align: center; padding-left: 6px; padding-right: 6px; }
.icon-btn { background: none; border: none; color: var(--text-faint); font-size: 14px; cursor: pointer; padding: 4px 8px; }
.link-danger { background: none; border: none; color: var(--danger); font-size: 12.5px; cursor: pointer; font-weight: 700; white-space: nowrap; }

.history-row { width: 100%; background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; padding: 14px; display: flex; justify-content: space-between; align-items: center; cursor: pointer; text-align: left; }
.history-stats { font-size: 12.5px; color: var(--text-soft); }
.history-detail-row { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px dashed var(--rule); gap: 10px; }
.search-input { margin-bottom: 4px; }

.p-name { font-weight: 700; font-size: 15.5px; color: var(--text); }
.p-meta { color: var(--text-soft); font-size: 12.5px; }

.act { border: none; border-radius: 9px; padding: 9px 14px; font-size: 13px; font-weight: 700; cursor: pointer; }
.act-ok { background: rgba(39,201,164,0.16); color: var(--ok-green); }
.act-gold { background: rgba(255,200,87,0.16); color: var(--gold); }
.act[disabled] { opacity: 0.4; cursor: not-allowed; }

.settings-card { background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; padding: 14px; }
.theme-toggle { display: flex; gap: 8px; margin-top: 10px; }
.theme-btn { flex: 1; border: 1px solid var(--rule); background: var(--panel-2); color: var(--text-soft); border-radius: 10px; padding: 10px; font-size: 13.5px; font-weight: 600; cursor: pointer; }
.theme-btn.selected { background: var(--accent1); color: #fff; border-color: var(--accent1); }
.settings-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.settings-row strong { color: var(--text); }

.switch { position: relative; display: inline-block; width: 44px; height: 26px; flex-shrink: 0; }
.switch input { opacity: 0; width: 0; height: 0; }
.slider { position: absolute; cursor: pointer; inset: 0; background: var(--rule); border-radius: 26px; transition: 0.2s; }
.slider:before { content: ""; position: absolute; height: 20px; width: 20px; left: 3px; bottom: 3px; background: #fff; border-radius: 50%; transition: 0.2s; }
.switch input:checked + .slider { background: var(--ok-green); }
.switch input:checked + .slider:before { transform: translateX(18px); }

.backup-card { background: var(--panel); border: 1px solid var(--rule); border-radius: 14px; padding: 16px; }
.backup-card h3 { font-family: var(--font-display); margin: 0 0 6px; font-size: 17px; color: var(--text); }
.backup-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.backup-actions .act { flex: 1 1 160px; }

.toast { position: fixed; bottom: 78px; left: 50%; transform: translateX(-50%); background: var(--panel-2); color: var(--text); border: 1px solid var(--rule); padding: 10px 18px; border-radius: 30px; font-size: 13.5px; z-index: 200; box-shadow: 0 6px 18px rgba(0,0,0,0.4); }
`;
const rootEl = document.getElementById("root");
ReactDOM.createRoot(rootEl).render(React.createElement(App));
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}
