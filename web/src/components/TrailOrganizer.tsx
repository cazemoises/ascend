import { useEffect, useState } from 'react'

import {
  createChallengeCollection,
  createChallengeGroup,
  listChallengeCollections,
  listChallengeGroups,
  reorderChallengeCollections,
  reorderChallengeGroups,
  updateChallengeCollection,
  updateChallengeGroup,
  type ChallengeCollection,
  type ChallengeGroup,
} from '../api'
import { IconChevron } from './icons'

// The teacher's panel for trilhas (groups) and níveis (collections): names,
// order and which level belongs where. onChange asks the list to reload.
export function TrailOrganizer({ onChange }: { onChange: () => void }) {
  const [collections, setCollections] = useState<ChallengeCollection[]>([])
  const [groups, setGroups] = useState<ChallengeGroup[]>([])

  const [newCollectionTitle, setNewCollectionTitle] = useState('')
  const [newCollectionGroupId, setNewCollectionGroupId] = useState('')
  // Per-row draft title, keyed by collection id — only entries the teacher
  // has actually touched exist here; everything else falls back to the
  // collection's own title.
  const [collectionEdits, setCollectionEdits] = useState<Record<string, string>>({})
  const [collectionActionError, setCollectionActionError] = useState<string | null>(null)
  const [collectionSaving, setCollectionSaving] = useState(false)

  const [newGroupTitle, setNewGroupTitle] = useState('')
  const [groupEdits, setGroupEdits] = useState<Record<string, string>>({})

  useEffect(() => {
    let active = true
    Promise.all([listChallengeCollections(), listChallengeGroups()])
      .then(([levels, trails]) => {
        if (!active) return
        setCollections(levels)
        setGroups(trails)
      })
      .catch((err) => active && setCollectionActionError(err instanceof Error ? err.message : 'Falha ao carregar as trilhas'))
    return () => {
      active = false
    }
  }, [])

  async function handleCreateCollection() {
    const title = newCollectionTitle.trim()
    if (title === '') return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const created = await createChallengeCollection({
        title,
        group_id: newCollectionGroupId === '' ? null : newCollectionGroupId,
      })
      setCollections((prev) => [...prev, created])
      setNewCollectionTitle('')
      setNewCollectionGroupId('')
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao criar coleção')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleRenameCollection(cc: ChallengeCollection) {
    const title = (collectionEdits[cc.id] ?? cc.title).trim()
    if (title === '' || title === cc.title) return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const updated = await updateChallengeCollection(cc.id, {
        title,
        ordinal: cc.ordinal,
        group_id: cc.group_id,
      })
      setCollections((prev) => prev.map((c) => (c.id === cc.id ? updated : c)))
      onChange()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao renomear coleção')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleChangeCollectionGroup(cc: ChallengeCollection, groupId: string) {
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const updated = await updateChallengeCollection(cc.id, {
        title: cc.title,
        ordinal: cc.ordinal,
        group_id: groupId === '' ? null : groupId,
      })
      setCollections((prev) => prev.map((c) => (c.id === cc.id ? updated : c)))
      onChange()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao mudar o grupo da coleção')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleMoveCollection(index: number, direction: -1 | 1) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= collections.length) return
    const a = collections[index]
    const b = collections[targetIndex]
    setCollectionActionError(null)
    try {
      await reorderChallengeCollections([
        { id: a.id, ordinal: b.ordinal },
        { id: b.id, ordinal: a.ordinal },
      ])
      setCollections((prev) => {
        const next = [...prev]
        next[index] = { ...b, ordinal: a.ordinal }
        next[targetIndex] = { ...a, ordinal: b.ordinal }
        return next
      })
      onChange()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao reordenar coleções')
    }
  }

  async function handleCreateGroup() {
    const title = newGroupTitle.trim()
    if (title === '') return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const created = await createChallengeGroup({ title })
      setGroups((prev) => [...prev, created])
      setNewGroupTitle('')
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao criar grupo')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleRenameGroup(cg: ChallengeGroup) {
    const title = (groupEdits[cg.id] ?? cg.title).trim()
    if (title === '' || title === cg.title) return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const updated = await updateChallengeGroup(cg.id, { title, ordinal: cg.ordinal })
      setGroups((prev) => prev.map((g) => (g.id === cg.id ? updated : g)))
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao renomear grupo')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleMoveGroup(index: number, direction: -1 | 1) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= groups.length) return
    const a = groups[index]
    const b = groups[targetIndex]
    setCollectionActionError(null)
    try {
      await reorderChallengeGroups([
        { id: a.id, ordinal: b.ordinal },
        { id: b.id, ordinal: a.ordinal },
      ])
      setGroups((prev) => {
        const next = [...prev]
        next[index] = { ...b, ordinal: a.ordinal }
        next[targetIndex] = { ...a, ordinal: b.ordinal }
        return next
      })
      onChange()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao reordenar grupos')
    }
  }

  return (
    <section className="collection-manager disclose" aria-label="Organizar trilhas e níveis">
      {collectionActionError ? <p className="status-message status-error">{collectionActionError}</p> : null}

      <h2 className="collection-manager__title">Trilhas</h2>
      <p className="collection-manager__hint">Aparecem como abas na lista, nesta ordem.</p>
      {groups.length === 0 ? (
        <p className="collection-manager__hint">Nenhuma trilha criada ainda.</p>
      ) : (
        groups.map((cg, index) => (
          <div className="collection-manager__row" key={cg.id}>
            <input
              value={groupEdits[cg.id] ?? cg.title}
              onChange={(e) => setGroupEdits((prev) => ({ ...prev, [cg.id]: e.target.value }))}
              onBlur={() => void handleRenameGroup(cg)}
              disabled={collectionSaving}
              aria-label={`Nome da trilha ${cg.title}`}
            />
            <div className="list-item__actions">
              <button type="button" className="list-item__icon-btn" title="Subir" aria-label={`Subir ${cg.title}`} disabled={collectionSaving || index === 0} onClick={() => void handleMoveGroup(index, -1)}>
                <IconChevron up />
              </button>
              <button type="button" className="list-item__icon-btn" title="Descer" aria-label={`Descer ${cg.title}`} disabled={collectionSaving || index === groups.length - 1} onClick={() => void handleMoveGroup(index, 1)}>
                <IconChevron />
              </button>
            </div>
          </div>
        ))
      )}
      <div className="collection-manager__create">
        <input
          value={newGroupTitle}
          onChange={(e) => setNewGroupTitle(e.target.value)}
          placeholder="Nova trilha"
          aria-label="Nome da nova trilha"
          disabled={collectionSaving}
        />
        <button type="button" className="btn" onClick={() => void handleCreateGroup()} disabled={collectionSaving || newGroupTitle.trim() === ''}>
          Criar trilha
        </button>
      </div>

      <h2 className="collection-manager__title collection-manager__title--spaced">Níveis</h2>
      <p className="collection-manager__hint">
        Nomeie como “Nível 2 — Laços” para a lista mostrar o número à parte. A ordem aqui é a ordem dentro da trilha.
      </p>
      {collections.length === 0 ? (
        <p className="collection-manager__hint">Nenhum nível criado ainda.</p>
      ) : (
        collections.map((cc, index) => (
          <div className="collection-manager__row" key={cc.id}>
            <input
              value={collectionEdits[cc.id] ?? cc.title}
              onChange={(e) => setCollectionEdits((prev) => ({ ...prev, [cc.id]: e.target.value }))}
              onBlur={() => void handleRenameCollection(cc)}
              disabled={collectionSaving}
              aria-label={`Nome do nível ${cc.title}`}
            />
            <select
              value={cc.group_id ?? ''}
              onChange={(e) => void handleChangeCollectionGroup(cc, e.target.value)}
              disabled={collectionSaving}
              aria-label={`Trilha de ${cc.title}`}
            >
              <option value="">Sem trilha</option>
              {groups.map((cg) => (
                <option key={cg.id} value={cg.id}>
                  {cg.title}
                </option>
              ))}
            </select>
            <div className="list-item__actions">
              <button type="button" className="list-item__icon-btn" title="Subir" aria-label={`Subir ${cc.title}`} disabled={collectionSaving || index === 0} onClick={() => void handleMoveCollection(index, -1)}>
                <IconChevron up />
              </button>
              <button type="button" className="list-item__icon-btn" title="Descer" aria-label={`Descer ${cc.title}`} disabled={collectionSaving || index === collections.length - 1} onClick={() => void handleMoveCollection(index, 1)}>
                <IconChevron />
              </button>
            </div>
          </div>
        ))
      )}
      <div className="collection-manager__create">
        <input
          value={newCollectionTitle}
          onChange={(e) => setNewCollectionTitle(e.target.value)}
          placeholder="Novo nível"
          aria-label="Nome do novo nível"
          disabled={collectionSaving}
        />
        <select value={newCollectionGroupId} onChange={(e) => setNewCollectionGroupId(e.target.value)} disabled={collectionSaving} aria-label="Trilha do novo nível">
          <option value="">Sem trilha</option>
          {groups.map((cg) => (
            <option key={cg.id} value={cg.id}>
              {cg.title}
            </option>
          ))}
        </select>
        <button type="button" className="btn" onClick={() => void handleCreateCollection()} disabled={collectionSaving || newCollectionTitle.trim() === ''}>
          Criar nível
        </button>
      </div>
    </section>
  )
}
