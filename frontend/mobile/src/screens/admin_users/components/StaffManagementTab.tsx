import React from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { tokens } from '../../../theme/tokens'
import type { UserAccount, UserRole } from '../../../types'
import { styles } from '../AdminUsersScreen.styles'

export function getRoleBadge(role: UserRole) {
  switch (role) {
    case 'SUPER_ADMIN':
      return { bg: '#EDE9FE', text: '#5B21B6' }
    case 'ADMIN':
      return { bg: '#E0F2FE', text: '#0369A1' }
    case 'MANAGER':
      return { bg: '#DCFCE7', text: '#15803D' }
    case 'SELLER':
      return { bg: '#FEF3C7', text: '#B45309' }
    default:
      return { bg: tokens.colors.surfaceMuted, text: tokens.colors.secondary }
  }
}

export interface StaffManagementTabProps {
  users: UserAccount[]
  usersLoading: boolean
  canManage: boolean
  canManageUser?: (u: UserAccount) => boolean
  canViewSalaries?: boolean
  onSelectUserDetail: (u: UserAccount) => void
  onOpenEdit: (u: UserAccount) => void
  onToggleActive: (u: UserAccount) => void
  onDeleteUser: (u: UserAccount) => void
  onResetPassword: (u: UserAccount) => void
}

export const StaffManagementTab: React.FC<StaffManagementTabProps> = ({
  users,
  usersLoading,
  canManage,
  canManageUser,
  canViewSalaries = true,
  onSelectUserDetail,
  onOpenEdit,
  onToggleActive,
  onDeleteUser,
  onResetPassword,
}) => {
  const [statusFilter, setStatusFilter] = React.useState<'ACTIVE' | 'INACTIVE' | 'ALL'>('ACTIVE')
  const [staffFilter, setStaffFilter] = React.useState<'ALL' | 'OPERATIONAL' | 'TEST'>('ALL')

  const isUserActive = (u: UserAccount) => u.isActive !== false && (u as any).is_active !== false

  const activeCount = React.useMemo(() => users.filter(isUserActive).length, [users])
  const inactiveCount = React.useMemo(() => users.filter((u) => !isUserActive(u)).length, [users])

  const statusScopedUsers = React.useMemo(() => {
    if (statusFilter === 'ACTIVE') return users.filter(isUserActive)
    if (statusFilter === 'INACTIVE') return users.filter((u) => !isUserActive(u))
    return users
  }, [users, statusFilter])

  const operationalCount = React.useMemo(() => {
    return statusScopedUsers.filter((u) => {
      const isSuper = u.role === 'SUPER_ADMIN' || (u.role as string) === 'SUPERADMIN'
      const isTest = u.is_test_account === true || u.isTestAccount === true
      return !isSuper && !isTest
    }).length
  }, [statusScopedUsers])

  const testCount = React.useMemo(() => {
    return statusScopedUsers.filter((u) => u.is_test_account === true || u.isTestAccount === true).length
  }, [statusScopedUsers])

  const displayedUsers = React.useMemo(() => {
    if (staffFilter === 'OPERATIONAL') {
      return statusScopedUsers.filter((u) => {
        const isSuper = u.role === 'SUPER_ADMIN' || (u.role as string) === 'SUPERADMIN'
        const isTest = u.is_test_account === true || u.isTestAccount === true
        return !isSuper && !isTest
      })
    }
    if (staffFilter === 'TEST') {
      return statusScopedUsers.filter((u) => u.is_test_account === true || u.isTestAccount === true)
    }
    return statusScopedUsers
  }, [statusScopedUsers, staffFilter])

  if (usersLoading && users.length === 0) {
    return (
      <View style={styles.centerLoading}>
        <ActivityIndicator size="small" color={tokens.colors.primaryContainer} />
        <Text style={styles.centerLoadingText}>Loading staff accounts...</Text>
      </View>
    )
  }

  return (
    <View>
      {/* Status Filter Chips (Default: Active only) */}
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
        <TouchableOpacity
          style={[styles.rolePickBtn, { flex: 1.1, paddingVertical: 6 }, statusFilter === 'ACTIVE' && styles.rolePickBtnActive]}
          onPress={() => setStatusFilter('ACTIVE')}
        >
          <Text style={[styles.rolePickText, statusFilter === 'ACTIVE' && styles.rolePickTextActive]}>
            Active ({activeCount})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.rolePickBtn, { flex: 1.1, paddingVertical: 6 }, statusFilter === 'INACTIVE' && styles.rolePickBtnActive]}
          onPress={() => setStatusFilter('INACTIVE')}
        >
          <Text style={[styles.rolePickText, statusFilter === 'INACTIVE' && styles.rolePickTextActive]}>
            Inactive ({inactiveCount})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.rolePickBtn, { flex: 0.9, paddingVertical: 6 }, statusFilter === 'ALL' && styles.rolePickBtnActive]}
          onPress={() => setStatusFilter('ALL')}
        >
          <Text style={[styles.rolePickText, statusFilter === 'ALL' && styles.rolePickTextActive]}>
            All ({users.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Account Type Filter Chips */}
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
        <TouchableOpacity
          style={[styles.rolePickBtn, { flex: 1, paddingVertical: 6 }, staffFilter === 'ALL' && styles.rolePickBtnActive]}
          onPress={() => setStaffFilter('ALL')}
        >
          <Text style={[styles.rolePickText, staffFilter === 'ALL' && styles.rolePickTextActive]}>
            All Types ({statusScopedUsers.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.rolePickBtn, { flex: 1.1, paddingVertical: 6 }, staffFilter === 'OPERATIONAL' && styles.rolePickBtnActive]}
          onPress={() => setStaffFilter('OPERATIONAL')}
        >
          <Text style={[styles.rolePickText, staffFilter === 'OPERATIONAL' && styles.rolePickTextActive]}>
            👥 Staff ({operationalCount})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.rolePickBtn, { flex: 0.9, paddingVertical: 6 }, staffFilter === 'TEST' && styles.rolePickBtnActive]}
          onPress={() => setStaffFilter('TEST')}
        >
          <Text style={[styles.rolePickText, staffFilter === 'TEST' && styles.rolePickTextActive]}>
            🧪 Test ({testCount})
          </Text>
        </TouchableOpacity>
      </View>

      {displayedUsers.length === 0 && (
        <View style={{ padding: 24, alignItems: 'center' }}>
          <Ionicons name="people-outline" size={32} color={tokens.colors.outline} />
          <Text style={{ marginTop: 8, fontSize: 13, color: tokens.colors.secondary }}>
            No accounts in this category.
          </Text>
        </View>
      )}

      {displayedUsers.map((u) => {
        const badge = getRoleBadge(u.role)
        const initial = u.name ? u.name.charAt(0).toUpperCase() : '?'
        const isTest = u.is_test_account === true || u.isTestAccount === true
        const isSuper = u.role === 'SUPER_ADMIN' || (u.role as string) === 'SUPERADMIN'

        return (
          <TouchableOpacity
            key={u.id}
            style={[styles.userCard, !u.isActive && styles.userCardInactive]}
            activeOpacity={0.85}
            onPress={() => onSelectUserDetail(u)}
          >
            {/* Top Identity Block */}
            <View style={styles.userCardTop}>
              <View style={[styles.avatarBox, !u.isActive && styles.avatarBoxInactive]}>
                <Text style={styles.avatarLetter}>{initial}</Text>
              </View>

              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {u.name}
                  </Text>
                  <View style={[styles.roleBadge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.roleBadgeText, { color: badge.text }]}>{u.role}</Text>
                  </View>
                </View>

                <Text style={styles.userEmail} numberOfLines={1}>
                  {u.email}
                </Text>

                <View style={styles.staffMetaRow}>
                  <View style={styles.deptBadge}>
                    <Ionicons name="business-outline" size={11} color={tokens.colors.secondary} />
                    <Text style={styles.deptBadgeText} numberOfLines={1}>{u.department || 'Main Counter'}</Text>
                  </View>
                  {Boolean(isTest) && (
                    <View style={[styles.deptBadge, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A', borderWidth: 1 }]}>
                      <Text style={{ fontSize: 10, color: '#B45309', fontWeight: '700' }}>🧪 Test</Text>
                    </View>
                  )}
                  {Boolean(isSuper) && (
                    <View style={[styles.deptBadge, { backgroundColor: '#EDE9FE', borderColor: '#DDD6FE', borderWidth: 1 }]}>
                      <Text style={{ fontSize: 10, color: '#5B21B6', fontWeight: '700' }}>⚙️ Root</Text>
                    </View>
                  )}
                  <View
                    style={[
                      styles.statusDotPill,
                      { backgroundColor: u.isActive ? tokens.colors.statusSuccess + '18' : '#FEE2E2' },
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDotSmall,
                        { backgroundColor: u.isActive ? tokens.colors.statusSuccess : '#DC2626' },
                      ]}
                    />
                    <Text
                      style={[
                        styles.statusDotText,
                        { color: u.isActive ? tokens.colors.statusSuccess : '#DC2626' },
                      ]}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Action Footer Toolbar */}
            <View style={styles.userCardDivider} />

            <View style={styles.userCardBottom}>
              <TouchableOpacity
                style={styles.statsPreviewBtn}
                onPress={(e) => {
                  e.stopPropagation?.()
                  onSelectUserDetail(u)
                }}
              >
                <Ionicons name="bar-chart" size={13} color={tokens.colors.primaryContainer} />
                <Text style={styles.statsPreviewBtnText}>
                  {canViewSalaries ? 'Performance & Raises' : 'Performance & Info'}
                </Text>
                <Ionicons name="chevron-forward" size={12} color={tokens.colors.primaryContainer} />
              </TouchableOpacity>

              {Boolean(canManageUser ? canManageUser(u) : canManage) && (
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <TouchableOpacity
                    style={styles.cardActionIconBtn}
                    onPress={(e) => {
                      e.stopPropagation?.()
                      onOpenEdit(u)
                    }}
                    accessibilityLabel={`Edit ${u.name}`}
                  >
                    <Ionicons name="pencil" size={13} color={tokens.colors.onBackground} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cardActionIconBtn, styles.resetIconBtn]}
                    onPress={(e) => {
                      e.stopPropagation?.()
                      onResetPassword(u)
                    }}
                    accessibilityLabel={`Reset password for ${u.name}`}
                  >
                    <Ionicons name="key-outline" size={13} color="#B45309" />
                  </TouchableOpacity>

                  {u.role !== 'SUPER_ADMIN' && (
                    <TouchableOpacity
                      style={[styles.cardActionIconBtn, !u.isActive && styles.reactivateIconBtn]}
                      onPress={(e) => {
                        e.stopPropagation?.()
                        onToggleActive(u)
                      }}
                      accessibilityLabel={u.isActive ? 'Deactivate user' : 'Reactivate user'}
                    >
                      <Ionicons
                        name={u.isActive ? 'pause' : 'play'}
                        size={13}
                        color={u.isActive ? tokens.colors.statusWarning : tokens.colors.statusSuccess}
                      />
                    </TouchableOpacity>
                  )}

                  {u.role !== 'SUPER_ADMIN' && (
                    <TouchableOpacity
                      testID={`btn-delete-user-${u.id}`}
                      style={[styles.cardActionIconBtn, styles.deleteIconBtn]}
                      onPress={(e) => {
                        e.stopPropagation?.()
                        onDeleteUser(u)
                      }}
                      accessibilityLabel={`Delete ${u.name}`}
                    >
                      <Ionicons name="trash-outline" size={13} color={tokens.colors.statusError} />
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </TouchableOpacity>
        )
      })}
    </View>
  )
}
