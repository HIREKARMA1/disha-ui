"use client"

import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { apiClient } from '@/lib/api'
import { toast } from 'react-hot-toast'
import { useAuth } from '@/hooks/useAuth'
import { DishaTopBar } from '@/components/ui/DishaTopBar'
import { formatSalaryRange } from '@/lib/currency'
import { formatEducationFieldForDisplay } from '@/lib/parseEducationField'
import { redirectGuestToLoginForApply } from '@/lib/pendingJobApplication'
import { buildAuthPath } from '@/lib/authLinks'
import {
    clearAutoApplyQueryParams,
    getUniversityApplyEligibility,
    getPassoutBatchApplyEligibility,
    resumePendingJobApplication,
    shouldAutoApplyForJob,
} from '@/lib/jobApplicationMessages'
import { QuickApplyModal } from '@/components/jobs/QuickApplyModal'
import { PostQuickApplySkillsNudgeDialog } from '@/components/jobs/PostQuickApplySkillsNudgeDialog'
import {
    resolveCampusDriveInterestOutcome,
    submitCampusDriveInterest,
    toastCampusDriveRequestStatus,
    getCampusDriveRequestApplyOverride,
    getJobInterestModalCopy,
    resolveJobInterestModalKind,
    isJobInterestGateMessage,
    type JobInterestModalKind,
} from '@/lib/campusDriveInterest'
import { CampusDriveInterestModal } from '@/components/jobs/CampusDriveInterestModal'
import { campusDriveRequestService } from '@/services/campusDriveRequestService'
import { parseEducationField } from '@/lib/parseEducationField'
import { formatPassoutBatchLabel } from '@/lib/passoutBatches'
import { profileService } from '@/services/profileService'
import { shouldShowPostApplySkillsNudge } from '@/lib/profileCompletion'
import { downloadBrochureFile } from '@/lib/downloadFile'
import {
    Loader2,
    AlertCircle,
    MapPin,
    Briefcase,
    Clock,
    Banknote,
    Calendar,
    Building2,
    Users,
    Share2,
    CheckCircle,
    Download,
    ExternalLink,
    Globe,
    Mail,
    Phone,
    Copy
} from 'lucide-react'
import { PremiumAccessModal } from '@/components/ui/PremiumAccessModal'

interface Job {
    id: string
    title: string
    brochure_url?: string | null
    description: string
    requirements?: string
    responsibilities?: string
    job_type: string
    status: string
    location: string | string[]
    remote_work: boolean
    travel_required: boolean
    salary_min?: number
    salary_max?: number
    salary_currency: string
    experience_min?: number
    experience_max?: number
    skills_required?: string[]
    application_deadline?: string
    max_applications: number
    current_applications: number
    views_count: number
    applications_count: number
    corporate_name?: string
    corporate_id?: string
    company_name?: string
    company_logo?: string
    company_website?: string
    company_address?: string
    company_size?: string
    company_type?: string
    company_founded?: number
    company_description?: string
    contact_person?: string
    contact_designation?: string
    industry?: string
    mode_of_work?: string
    number_of_openings?: number
    perks_and_benefits?: string
    eligibility_criteria?: string
    is_active: boolean
    can_apply: boolean
    created_at?: string
    education_level?: string | string[]
    education_degree?: string | string[]
    education_branch?: string | string[]
    passout_batches?: string | string[]
    assigned_university_ids?: string[]  // List of university IDs this job is assigned to
    is_public?: boolean
    public_access_level?: 'premium' | 'all'
    [key: string]: any
}

export default function PublicJobPage() {
    const params = useParams()
    const router = useRouter()
    const { isAuthenticated, user, isLoading: authLoading } = useAuth()
    const publicLinkToken = params?.public_link_token as string

    const [job, setJob] = useState<Job | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [hasApplied, setHasApplied] = useState(false)
    const [showQuickApplyModal, setShowQuickApplyModal] = useState(false)
    const [showSkillsNudge, setShowSkillsNudge] = useState(false)
    const [activeTab, setActiveTab] = useState<'description' | 'company'>('description')
    const [corporateProfile, setCorporateProfile] = useState<any>(null)
    const [studentUniversityId, setStudentUniversityId] = useState<string | null>(null)
    const [studentGraduationYear, setStudentGraduationYear] = useState<number | null>(null)
    const [studentBatch, setStudentBatch] = useState<string | null>(null)
    const [showShareDropdown, setShowShareDropdown] = useState(false)
    const [showPremiumModal, setShowPremiumModal] = useState(false)
    const [showCampusDriveInterestModal, setShowCampusDriveInterestModal] = useState(false)
    const [interestModalKind, setInterestModalKind] = useState<JobInterestModalKind>('campus_drive')
    const [campusDriveInterestSubmitting, setCampusDriveInterestSubmitting] = useState(false)
    const [hasAcceptedCampusDriveRequest, setHasAcceptedCampusDriveRequest] = useState(false)
    const [isDownloadingBrochure, setIsDownloadingBrochure] = useState(false)
    const autoApplyAttempted = useRef(false)

    useEffect(() => {
        if (publicLinkToken) {
            fetchPublicJob()
        }
    }, [publicLinkToken])

    // Persist campus-drive request button state from backend for this student+job.
    useEffect(() => {
        if (!job?.id || !isAuthenticated || user?.user_type !== 'student') return
        let cancelled = false
        void (async () => {
            try {
                const existing = await campusDriveRequestService.getMyRequestForJob(job.id)
                if (cancelled || !existing.exists || !existing.status) return
                setJob((prev: any) =>
                    prev
                        ? { ...prev, campus_drive_request_status: existing.status }
                        : prev
                )
                if (existing.status === 'accepted') {
                    setHasAcceptedCampusDriveRequest(true)
                }
            } catch {
                // ignore — button falls back to Apply until known
            }
        })()
        return () => {
            cancelled = true
        }
    }, [job?.id, isAuthenticated, user?.user_type])

    useEffect(() => {
        // Check if user just logged in and should be redirected here
        if (isAuthenticated && user?.user_type === 'student') {
            const redirectUrl = localStorage.getItem('redirect_after_login')
            if (redirectUrl && redirectUrl.includes(publicLinkToken)) {
                // Clear the redirect URL since we're already here
                localStorage.removeItem('redirect_after_login')
                // Check application status after redirect
                if (job?.id) {
                    checkApplicationStatus()
                }
            }
        }
    }, [isAuthenticated, user, publicLinkToken, job?.id])

    // After login/register from Quick Apply: open Quick Apply form
    useEffect(() => {
        if (!job || authLoading || autoApplyAttempted.current) return
        if (!shouldAutoApplyForJob(job.id)) return

        if (!isAuthenticated) {
            autoApplyAttempted.current = true
            redirectGuestToLoginForApply(router, job.id, `/jobs/public/${publicLinkToken}`)
            return
        }
        if (user?.user_type !== 'student') {
            clearAutoApplyQueryParams()
            autoApplyAttempted.current = true
            return
        }

        autoApplyAttempted.current = true
        clearAutoApplyQueryParams()
        setShowQuickApplyModal(true)
    }, [job, authLoading, isAuthenticated, user, router, publicLinkToken])

    useEffect(() => {
        if (job?.corporate_id) {
            fetchCorporateProfile()
        }
    }, [job?.corporate_id])

    useEffect(() => {
        // Check if user has already applied for this job
        if (isAuthenticated && user?.user_type === 'student' && job?.id) {
            checkApplicationStatus()
        }
    }, [isAuthenticated, user, job?.id])

    useEffect(() => {
        // Fetch student profile to get university_id
        const fetchStudentProfile = async () => {
            if (isAuthenticated && user?.user_type === 'student') {
                try {
                    const profile = await apiClient.getStudentProfile()
                    setStudentUniversityId(profile.university_id || null)
                    setStudentGraduationYear(profile.graduation_year ?? null)
                    setStudentBatch(profile.batch || null)
                } catch (err) {
                    console.warn('Could not fetch student profile:', err)
                }
            }
        }
        fetchStudentProfile()
    }, [isAuthenticated, user])

    useEffect(() => {
        // Close dropdown when clicking outside
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement
            if (showShareDropdown && !target.closest('.share-dropdown-container')) {
                setShowShareDropdown(false)
            }
        }

        if (showShareDropdown) {
            document.addEventListener('mousedown', handleClickOutside)
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside)
        }
    }, [showShareDropdown])

    const fetchPublicJob = async () => {
        try {
            setLoading(true)
            setError(null)
            console.log('Fetching public job with token:', publicLinkToken)
            const response = await apiClient.getPublicJob(publicLinkToken)
            console.log('Public job response:', response)
            if (response) {
                setJob(response)
                if (response.campus_drive_request_status === 'accepted') {
                    setHasAcceptedCampusDriveRequest(true)
                }
                if (response.application_status === 'applied') {
                    setHasApplied(true)
                }
            } else {
                setError('Job not found or not publicly accessible')
            }
        } catch (err: any) {
            console.error('Error fetching public job:', err)
            console.error('Error response:', err.response)
            const errorMessage = err.response?.data?.detail || err.message || 'Job not found or not publicly accessible'
            setError(errorMessage)
            toast.error(errorMessage)
        } finally {
            setLoading(false)
        }
    }

    const fetchCorporateProfile = async () => {
        if (!job?.corporate_id) return
        try {
            const profile = await apiClient.getPublicCorporateProfile(job.corporate_id)
            setCorporateProfile(profile)
        } catch (err) {
            console.warn('Could not fetch corporate profile:', err)
        }
    }

    const checkApplicationStatus = async () => {
        if (!job?.id || !isAuthenticated || user?.user_type !== 'student') return
        try {
            const response = await apiClient.client.get('/applications/student/applications')
            // Check if there's an application for this job
            if (response.data) {
                let applications = []
                if (Array.isArray(response.data)) {
                    applications = response.data
                } else if (response.data.applications && Array.isArray(response.data.applications)) {
                    applications = response.data.applications
                }
                const hasApplication = applications.some((app: any) => app.job_id === job.id)
                setHasApplied(hasApplication)
            }
        } catch (err) {
            console.warn('Could not check application status:', err)
            // If error, assume not applied
            setHasApplied(false)
        }
    }

    const canStudentApply = () => {
        const universityEligibility = getUniversityApplyEligibility({
            isPublic: job?.is_public,
            publicAccessLevel: job?.public_access_level,
            assignedUniversityIds: job?.assigned_university_ids,
            isAuthenticatedStudent: Boolean(
                isAuthenticated && user?.user_type === 'student'
            ),
            studentUniversityId,
            isCampusDrive: Boolean(job?.is_campus_drive),
            hasAcceptedCampusDriveRequest:
                hasAcceptedCampusDriveRequest ||
                job?.campus_drive_request_status === 'accepted',
        })
        if (!universityEligibility.canApply) {
            return universityEligibility
        }
        return getPassoutBatchApplyEligibility({
            passoutBatches: job?.passout_batches,
            isAuthenticatedStudent: Boolean(
                isAuthenticated && user?.user_type === 'student'
            ),
            studentGraduationYear,
            studentBatch,
        })
    }

    const requestApplyOverride = getCampusDriveRequestApplyOverride(
        job?.campus_drive_request_status
    )

    const handleApplyClick = async () => {
        if (!isAuthenticated) {
            if (job) {
                redirectGuestToLoginForApply(router, job.id, `/jobs/public/${publicLinkToken}`)
            }
            return
        }

        if (user?.user_type !== 'student') {
            toast.error('Only students can apply for jobs')
            return
        }

        if (hasApplied) return

        if (requestApplyOverride === 'pending' || requestApplyOverride === 'rejected') {
            toastCampusDriveRequestStatus(
                requestApplyOverride,
                resolveJobInterestModalKind({
                    isPublic: job?.is_public,
                    publicAccessLevel: job?.public_access_level,
                    isCampusDrive: Boolean(job?.is_campus_drive),
                })
            )
            return
        }

        // Check university assignment before applying
        const eligibility = canStudentApply()
        if (!eligibility.canApply) {
            const reason = eligibility.reason || 'You are not eligible to apply for this job'
            if (isJobInterestGateMessage(reason) && job) {
                const kind = resolveJobInterestModalKind({
                    isPublic: job.is_public,
                    publicAccessLevel: job.public_access_level,
                    isCampusDrive: Boolean(job.is_campus_drive),
                    reason,
                })
                const { outcome } = await resolveCampusDriveInterestOutcome(job.id)
                if (outcome === 'accepted') {
                    setHasAcceptedCampusDriveRequest(true)
                    setJob((prev: any) =>
                        prev ? { ...prev, campus_drive_request_status: 'accepted' } : prev
                    )
                    setShowQuickApplyModal(true)
                    return
                }
                if (outcome === 'pending' || outcome === 'rejected') {
                    setJob((prev: any) =>
                        prev ? { ...prev, campus_drive_request_status: outcome } : prev
                    )
                    toastCampusDriveRequestStatus(outcome, kind)
                    return
                }
                if (outcome === 'show_interest_modal') {
                    setInterestModalKind(kind)
                    setShowCampusDriveInterestModal(true)
                    return
                }
            }
            toast.error(reason)
            return
        }

        setShowQuickApplyModal(true)
    }

    const handleCampusDriveStillInterested = async () => {
        if (!job || campusDriveInterestSubmitting) return
        setCampusDriveInterestSubmitting(true)
        try {
            const result = await submitCampusDriveInterest(job.id)
            if (result.ok) {
                setShowCampusDriveInterestModal(false)
                if (result.status) {
                    setJob((prev: any) =>
                        prev ? { ...prev, campus_drive_request_status: result.status } : prev
                    )
                }
                if (result.status === 'accepted') {
                    setHasAcceptedCampusDriveRequest(true)
                }
            }
        } finally {
            setCampusDriveInterestSubmitting(false)
        }
    }

    const handleCampusDriveInterestFromQuickApply = (
        status?: 'pending' | 'accepted' | 'rejected'
    ) => {
        if (!job) return
        if (status) {
            setJob((prev: any) =>
                prev ? { ...prev, campus_drive_request_status: status } : prev
            )
        }
        if (status === 'accepted') {
            setHasAcceptedCampusDriveRequest(true)
        }
        setShowQuickApplyModal(false)
    }

    const getSalaryDisplay = () => formatSalaryRange(job?.salary_min, job?.salary_max, 'Not disclosed')

    const formatExperience = () => {
        if (!job?.experience_min && !job?.experience_max) return 'Not specified'
        if (job.experience_min && job.experience_max) {
            return `${job.experience_min}-${job.experience_max} years`
        }
        if (job.experience_min) return `${job.experience_min}+ years`
        return `Up to ${job.experience_max} years`
    }

    const formatDate = (dateString?: string) => {
        if (!dateString) return 'Not specified'
        try {
            return new Date(dateString).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            })
        } catch {
            return 'Not specified'
        }
    }

    const getWorkMode = () => {
        if (job?.mode_of_work) {
            return job.mode_of_work.charAt(0).toUpperCase() + job.mode_of_work.slice(1)
        }
        if (job?.remote_work) return 'Remote'
        return 'On-site'
    }

    const getShareUrl = () => {
        if (typeof window !== 'undefined') {
            return window.location.href
        }
        return ''
    }

    const getShareText = () => {
        if (job) {
            return `Check out this job opportunity: ${job.title} at ${job.company_name || job.corporate_name || 'Company'}`
        }
        return 'Check out this job opportunity!'
    }

    const handleShareWhatsApp = () => {
        const url = encodeURIComponent(getShareUrl())
        const text = encodeURIComponent(getShareText())
        window.open(`https://wa.me/?text=${text}%20${url}`, '_blank')
    }

    const handleShareLinkedIn = () => {
        const url = encodeURIComponent(getShareUrl())
        const summary = encodeURIComponent(getShareText())
        window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${url}`, '_blank')
    }

    const handleShareFacebook = () => {
        const url = encodeURIComponent(getShareUrl())
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank')
    }

    const handleCopyLink = () => {
        navigator.clipboard.writeText(getShareUrl())
        toast.success('Link copied to clipboard!')
        setShowShareDropdown(false)
    }

    const handleDownloadBrochure = async () => {
        if (!job?.brochure_url) return
        setIsDownloadingBrochure(true)
        try {
            const suggestedName = `${job.title || 'Job'}_Brochure.pdf`
            await downloadBrochureFile(job.brochure_url, suggestedName)
            toast.success('Brochure download started!')
        } catch (err) {
            console.error('Failed to download brochure:', err)
            toast.error('Failed to download brochure. Please try again.')
        } finally {
            setIsDownloadingBrochure(false)
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
                <DishaTopBar searchPlaceholder="Search jobs, events, resources…" />
                <div className="flex items-center justify-center min-h-[60vh]">
                    <div className="text-center">
                        <Loader2 className="w-8 h-8 animate-spin text-primary-600 mx-auto mb-4" />
                        <p className="text-gray-600 dark:text-gray-400">Loading job details...</p>
                    </div>
                </div>
            </div>
        )
    }

    if (error || !job) {
        return (
            <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
                <DishaTopBar searchPlaceholder="Search jobs, events, resources…" />
                <div className="flex items-center justify-center min-h-[60vh] px-4">
                    <div className="text-center">
                        <AlertCircle className="w-12 h-12 text-red-600 dark:text-red-400 mx-auto mb-4" />
                        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                            Job Not Found
                        </h2>
                        <p className="text-gray-600 dark:text-gray-400 mb-4">
                            {error || 'This job is not publicly accessible or has been removed.'}
                        </p>
                        <Button onClick={() => router.push(buildAuthPath('/auth/login'))}>
                            Go to Login
                        </Button>
                    </div>
                </div>
            </div>
        )
    }

    const companyName = job.company_name || job.corporate_name || corporateProfile?.company_name || 'Company'
    const companyLogo = job.company_logo || corporateProfile?.company_logo

    // Merge company information from job and corporate profile
    const companyInfo = {
        name: companyName,
        logo: companyLogo,
        industry: job.industry || corporateProfile?.industry,
        description: job.company_description || corporateProfile?.description,
        founded: job.company_founded || corporateProfile?.founded_year,
        size: job.company_size || corporateProfile?.company_size,
        type: job.company_type || corporateProfile?.company_type,
        address: job.company_address || corporateProfile?.address,
        website: job.company_website || corporateProfile?.website_url,
        contactPerson: job.contact_person || corporateProfile?.contact_person,
        contactDesignation: job.contact_designation || corporateProfile?.contact_designation,
    }

    // Check eligibility once
    const eligibility = canStudentApply()
    const isEligibleToApply = eligibility.canApply
    const educationDegrees = parseEducationField(job.education_degree)
    const educationBranches = parseEducationField(job.education_branch)
    const passoutBatches = parseEducationField(job.passout_batches)

    return (
        <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
            <DishaTopBar searchPlaceholder="Search jobs, events, resources…" />

            <PremiumAccessModal
                isOpen={showPremiumModal}
                onClose={() => setShowPremiumModal(false)}
            />

            <div className="w-full pt-6 pb-12">
                <div className="w-full px-4 sm:px-6 lg:px-8 mb-6">
                    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 sm:p-8">
                        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
                            {/* Main Content - Left Side */}
                            <div className="flex-1 min-w-0 w-full">
                                {/* Job Header Card */}
                                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-8">
                                    <div className="flex flex-col md:flex-row items-center md:items-start gap-6 mb-8">
                                        {companyInfo.logo ? (
                                            <div className="relative">
                                                <img
                                                    src={companyInfo.logo}
                                                    alt={companyInfo.name}
                                                    className="w-24 h-24 rounded-xl object-cover border-2 border-gray-200 dark:border-gray-700"
                                                />

                                            </div>
                                        ) : (
                                            <div className="w-24 h-24 rounded-xl bg-gradient-to-br from-primary-500 via-primary-600 to-primary-700 flex items-center justify-center text-white text-3xl font-bold ring-4 ring-primary-100 dark:ring-primary-900/30">
                                                {companyInfo.name.charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="flex-1 w-full text-center md:text-left">
                                            <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white mb-3 leading-tight">
                                                {job.title}
                                            </h1>
                                            <p className="text-xl text-gray-700 dark:text-gray-300 mb-4 font-medium">
                                                {companyInfo.name}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600 dark:text-gray-400">
                                                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <MapPin className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                                                    <span className="font-medium">{Array.isArray(job.location) ? job.location.join(', ') : job.location}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <span className="text-primary-600 dark:text-primary-400 font-semibold">•</span>
                                                    <span className="font-medium">{getWorkMode()}</span>
                                                </div>
                                                {job.created_at && (
                                                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                        <Calendar className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                                                        <span className="font-medium">Updated {formatDate(job.created_at)}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Job Details Grid */}
                                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-6 border-t border-gray-200 dark:border-gray-700">
                                        <div className="flex items-start gap-3 p-4 bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 rounded-xl">
                                            <div className="p-2 bg-green-100 dark:bg-green-900/40 rounded-lg">
                                                <Banknote className="w-5 h-5 text-green-600 dark:text-green-400" />
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-1">Salary</p>
                                                <p className="text-sm font-bold text-gray-900 dark:text-white">{getSalaryDisplay()}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-start gap-3 p-4 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 rounded-xl">
                                            <div className="p-2 bg-blue-100 dark:bg-blue-900/40 rounded-lg">
                                                <Briefcase className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-1">Experience</p>
                                                <p className="text-sm font-bold text-gray-900 dark:text-white">{formatExperience()}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-start gap-3 p-4 bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-900/20 dark:to-pink-900/20 rounded-xl">
                                            <div className="p-2 bg-purple-100 dark:bg-purple-900/40 rounded-lg">
                                                <Clock className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-1">Job Type</p>
                                                <p className="text-sm font-bold text-gray-900 dark:text-white capitalize">
                                                    {job.job_type.replace('_', ' ')}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-start gap-3 p-4 bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-900/20 dark:to-amber-900/20 rounded-xl">
                                            <div className="p-2 bg-orange-100 dark:bg-orange-900/40 rounded-lg">
                                                <Users className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-1">Openings</p>
                                                <p className="text-sm font-bold text-gray-900 dark:text-white">
                                                    {job.number_of_openings || 'Not specified'}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {(educationDegrees.length > 0 || educationBranches.length > 0 || passoutBatches.length > 0) && (
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
                                            {educationDegrees.length > 0 && (
                                                <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-xl border border-green-100 dark:border-green-800/40">
                                                    <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-2">Education Degree</p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {educationDegrees.map((degree, index) => (
                                                            <span
                                                                key={`${degree}-${index}`}
                                                                className="px-3 py-1 bg-white dark:bg-gray-800 text-green-800 dark:text-green-300 rounded-lg text-sm font-semibold border border-green-200 dark:border-green-700"
                                                            >
                                                                {degree}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {educationBranches.length > 0 && (
                                                <div className="p-4 bg-purple-50 dark:bg-purple-900/20 rounded-xl border border-purple-100 dark:border-purple-800/40">
                                                    <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-2">Education Branch</p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {educationBranches.map((branch, index) => (
                                                            <span
                                                                key={`${branch}-${index}`}
                                                                className="px-3 py-1 bg-white dark:bg-gray-800 text-purple-800 dark:text-purple-300 rounded-lg text-sm font-semibold border border-purple-200 dark:border-purple-700"
                                                            >
                                                                {branch}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                            {passoutBatches.length > 0 && (
                                                <div className="p-4 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-100 dark:border-amber-800/40">
                                                    <p className="text-xs text-gray-600 dark:text-gray-400 font-medium mb-2">Passout Batch</p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {passoutBatches.map((batch, index) => (
                                                            <span
                                                                key={`${batch}-${index}`}
                                                                className="px-3 py-1 bg-white dark:bg-gray-800 text-amber-800 dark:text-amber-300 rounded-lg text-sm font-semibold border border-amber-200 dark:border-amber-700"
                                                            >
                                                                {formatPassoutBatchLabel(batch)}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Sidebar - Right Side */}
                            <div className="w-full lg:w-64 xl:w-72 flex-shrink-0 space-y-6">
                                {/* Action Buttons Card */}
                                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 sticky top-6">
                                    <div className="space-y-4">
                                        {hasApplied ? (
                                            <div className="w-full bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-900/30 dark:to-emerald-900/30 border-2 border-green-300 dark:border-green-700 rounded-xl p-5 text-center shadow-md">
                                                <div className="w-12 h-12 bg-green-100 dark:bg-green-900/50 rounded-full flex items-center justify-center mx-auto mb-3">
                                                    <CheckCircle className="w-7 h-7 text-green-600 dark:text-green-400" />
                                                </div>
                                                <p className="text-base font-bold text-green-900 dark:text-green-200 mb-1">
                                                    Successfully Applied!
                                                </p>
                                                <p className="text-sm text-green-700 dark:text-green-300">
                                                    You have successfully applied for this job
                                                </p>
                                            </div>
                                        ) : (
                                            <Button
                                                onClick={handleApplyClick}
                                                disabled={
                                                    !job.can_apply ||
                                                    hasApplied ||
                                                    Boolean(requestApplyOverride)
                                                }
                                                className="w-full bg-gradient-to-r from-primary-600 to-primary-700 hover:from-primary-700 hover:to-primary-800 text-white disabled:bg-gray-400 disabled:cursor-not-allowed shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                                                size="lg"
                                                title={
                                                    hasApplied
                                                        ? 'You have already applied for this job'
                                                        : requestApplyOverride === 'pending'
                                                            ? 'Your request is pending admin review'
                                                            : requestApplyOverride === 'rejected'
                                                                ? 'Your request was rejected'
                                                                : !job.can_apply
                                                                    ? 'Applications are not currently open for this job'
                                                                    : !isEligibleToApply
                                                                        ? eligibility.reason || 'You are not eligible to apply for this job'
                                                                        : ''
                                                }
                                            >
                                                <CheckCircle className="w-5 h-5 mr-2" />
                                                {requestApplyOverride === 'pending'
                                                    ? 'Pending'
                                                    : requestApplyOverride === 'rejected'
                                                        ? 'Rejected'
                                                        : 'Quick Apply'}
                                            </Button>
                                        )}

                                        {job.brochure_url && (
                                            <Button
                                                variant="outline"
                                                onClick={handleDownloadBrochure}
                                                disabled={isDownloadingBrochure}
                                                className="w-full border-2 hover:border-primary-300 dark:hover:border-primary-700 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-all duration-200"
                                            >
                                                {isDownloadingBrochure ? (
                                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                ) : (
                                                    <Download className="w-4 h-4 mr-2" />
                                                )}
                                                {isDownloadingBrochure ? 'Downloading…' : 'Download Brochure'}
                                            </Button>
                                        )}

                                        <div className="relative w-full share-dropdown-container">
                                            <Button
                                                variant="outline"
                                                className="w-full border-2 hover:border-primary-300 dark:hover:border-primary-700 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-all duration-200"
                                                onClick={() => setShowShareDropdown(!showShareDropdown)}
                                                onMouseEnter={() => setShowShareDropdown(true)}
                                            >
                                                <Share2 className="w-4 h-4 mr-2" />
                                                Share
                                            </Button>

                                            {/* Share Dropdown */}
                                            {showShareDropdown && (
                                                <div
                                                    className="absolute top-full left-0 mt-2 w-full bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 shadow-lg z-50 py-2"
                                                    onMouseLeave={() => setShowShareDropdown(false)}
                                                >
                                                    {/* WhatsApp */}
                                                    <button
                                                        onClick={handleShareWhatsApp}
                                                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-green-50 dark:hover:bg-green-900/20 transition-colors"
                                                    >
                                                        <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center flex-shrink-0">
                                                            <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24">
                                                                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                                                            </svg>
                                                        </div>
                                                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">WhatsApp</span>
                                                    </button>

                                                    {/* Copy Link */}
                                                    <button
                                                        onClick={handleCopyLink}
                                                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                                                    >
                                                        <div className="w-8 h-8 bg-gray-600 rounded-full flex items-center justify-center flex-shrink-0">
                                                            <Copy className="w-4 h-4 text-white" />
                                                        </div>
                                                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Copy Link</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Eligibility Card */}
                                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6">
                                    <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                        <div className="w-1 h-5 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                        Eligibility
                                    </h3>
                                    <div className="space-y-3">
                                        {job.experience_min || job.experience_max ? (
                                            <div className="flex items-center gap-2 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                <Briefcase className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                                                    {formatExperience()} experience
                                                </p>
                                            </div>
                                        ) : (
                                            <p className="text-sm text-gray-600 dark:text-gray-400">Open to all</p>
                                        )}
                                        {job.education_level && (
                                            <div className="flex items-center gap-2 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                <Building2 className="w-4 h-4 text-primary-600 dark:text-primary-400" />
                                                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                                                    {formatEducationFieldForDisplay(job.education_level)}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Tabs - Full Width */}
                <div className="w-full px-4 sm:px-6 lg:px-8">
                    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                        <div className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/30">
                            <div className="flex space-x-1 px-6">
                                <button
                                    onClick={() => setActiveTab('description')}
                                    className={`relative py-4 px-6 font-semibold text-sm transition-all duration-200 ${activeTab === 'description'
                                        ? 'text-primary-600 dark:text-primary-400'
                                        : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
                                        }`}
                                >
                                    Job Description
                                    {activeTab === 'description' && (
                                        <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-primary-500 to-primary-600"></span>
                                    )}
                                </button>
                                <button
                                    onClick={() => setActiveTab('company')}
                                    className={`relative py-4 px-6 font-semibold text-sm transition-all duration-200 ${activeTab === 'company'
                                        ? 'text-primary-600 dark:text-primary-400'
                                        : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300'
                                        }`}
                                >
                                    Company Information
                                    {activeTab === 'company' && (
                                        <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-primary-500 to-primary-600"></span>
                                    )}
                                </button>
                            </div>
                        </div>

                        <div className="p-4 sm:p-6 lg:p-8">
                            {activeTab === 'description' && (
                                <div className="space-y-8">
                                    {job.description && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                About the Role
                                            </h3>
                                            <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed">
                                                {job.description}
                                            </div>
                                        </div>
                                    )}

                                    {job.responsibilities && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Responsibilities
                                            </h3>
                                            <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed">
                                                {job.responsibilities}
                                            </div>
                                        </div>
                                    )}

                                    {job.requirements && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Requirements
                                            </h3>
                                            <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed">
                                                {job.requirements}
                                            </div>
                                        </div>
                                    )}

                                    {job.skills_required && job.skills_required.length > 0 && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Required Skills
                                            </h3>
                                            <div className="flex flex-wrap gap-3">
                                                {job.skills_required.map((skill: string, index: number) => (
                                                    <span
                                                        key={index}
                                                        className="px-4 py-2 bg-gradient-to-r from-primary-50 to-primary-100 dark:from-primary-900/30 dark:to-primary-800/30 text-primary-700 dark:text-primary-300 rounded-lg text-sm font-semibold border border-primary-200 dark:border-primary-800 shadow-sm hover:shadow-md transition-shadow"
                                                    >
                                                        {skill}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {job.perks_and_benefits && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Perks & Benefits
                                            </h3>
                                            <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed">
                                                {job.perks_and_benefits}
                                            </div>
                                        </div>
                                    )}

                                    {job.eligibility_criteria && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Eligibility Criteria
                                            </h3>
                                            <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed">
                                                {job.eligibility_criteria}
                                            </div>
                                        </div>
                                    )}

                                    {educationDegrees.length > 0 && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Education Degree
                                            </h3>
                                            <div className="flex flex-wrap gap-2">
                                                {educationDegrees.map((degree, index) => (
                                                    <span
                                                        key={`${degree}-${index}`}
                                                        className="px-3 py-2 bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300 rounded-lg font-medium border border-green-200 dark:border-green-700"
                                                    >
                                                        {degree}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {educationBranches.length > 0 && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Education Branch
                                            </h3>
                                            <div className="flex flex-wrap gap-2">
                                                {educationBranches.map((branch, index) => (
                                                    <span
                                                        key={`${branch}-${index}`}
                                                        className="px-3 py-2 bg-purple-50 dark:bg-purple-900/20 text-purple-800 dark:text-purple-300 rounded-lg font-medium border border-purple-200 dark:border-purple-700"
                                                    >
                                                        {branch}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {passoutBatches.length > 0 && (
                                        <div>
                                            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                                                <div className="w-1 h-6 bg-gradient-to-b from-primary-500 to-primary-600 rounded-full"></div>
                                                Passout Batch
                                            </h3>
                                            <div className="flex flex-wrap gap-2">
                                                {passoutBatches.map((batch, index) => (
                                                    <span
                                                        key={`${batch}-${index}`}
                                                        className="px-3 py-2 bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 rounded-lg font-medium border border-amber-200 dark:border-amber-700"
                                                    >
                                                        {formatPassoutBatchLabel(batch)}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {job.application_deadline && (
                                        <div className="bg-gradient-to-r from-yellow-50 to-amber-50 dark:from-yellow-900/30 dark:to-amber-900/30 border-2 border-yellow-200 dark:border-yellow-800 rounded-xl p-5 shadow-md">
                                            <div className="flex items-center gap-3">
                                                <div className="p-2 bg-yellow-100 dark:bg-yellow-900/50 rounded-lg">
                                                    <Calendar className="w-6 h-6 text-yellow-600 dark:text-yellow-400" />
                                                </div>
                                                <div>
                                                    <p className="text-sm font-bold text-yellow-900 dark:text-yellow-200 mb-1">
                                                        Application Deadline
                                                    </p>
                                                    <p className="text-base font-semibold text-yellow-800 dark:text-yellow-300">
                                                        {formatDate(job.application_deadline)}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {activeTab === 'company' && (
                                <div className="space-y-6">
                                    <div className="flex items-start gap-4">
                                        {companyInfo.logo ? (
                                            <img
                                                src={companyInfo.logo}
                                                alt={companyInfo.name}
                                                className="w-20 h-20 rounded-lg object-cover border-2 border-gray-200 dark:border-gray-700 shadow-md"
                                            />
                                        ) : (
                                            <div className="w-20 h-20 rounded-lg bg-gradient-to-br from-primary-500 via-primary-600 to-primary-700 flex items-center justify-center text-white text-2xl font-bold shadow-lg">
                                                {companyInfo.name.charAt(0).toUpperCase()}
                                            </div>
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2 break-words">
                                                {companyInfo.name}
                                            </h3>
                                            {companyInfo.industry && (
                                                <p className="text-base text-gray-600 dark:text-gray-400 mb-3 font-medium break-words">{companyInfo.industry}</p>
                                            )}
                                            {companyInfo.description ? (
                                                <p className="text-gray-700 dark:text-gray-300 leading-relaxed break-words whitespace-pre-wrap">{companyInfo.description}</p>
                                            ) : (
                                                <p className="text-gray-500 dark:text-gray-400 italic">No company description available.</p>
                                            )}
                                        </div>
                                    </div>

                                    {(companyInfo.founded || companyInfo.size || companyInfo.type || companyInfo.address || companyInfo.website || companyInfo.contactPerson) ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            {companyInfo.founded && (
                                                <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <div className="p-2 bg-primary-100 dark:bg-primary-900/40 rounded-lg flex-shrink-0">
                                                        <Calendar className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Founded</p>
                                                        <p className="text-sm font-semibold text-gray-900 dark:text-white break-words">{companyInfo.founded}</p>
                                                    </div>
                                                </div>
                                            )}
                                            {companyInfo.size && (
                                                <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <div className="p-2 bg-primary-100 dark:bg-primary-900/40 rounded-lg flex-shrink-0">
                                                        <Users className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Company Size</p>
                                                        <p className="text-sm font-semibold text-gray-900 dark:text-white break-words">{companyInfo.size}</p>
                                                    </div>
                                                </div>
                                            )}
                                            {companyInfo.type && (
                                                <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <div className="p-2 bg-primary-100 dark:bg-primary-900/40 rounded-lg flex-shrink-0">
                                                        <Building2 className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Company Type</p>
                                                        <p className="text-sm font-semibold text-gray-900 dark:text-white break-words">{companyInfo.type}</p>
                                                    </div>
                                                </div>
                                            )}
                                            {companyInfo.address && (
                                                <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <div className="p-2 bg-primary-100 dark:bg-primary-900/40 rounded-lg flex-shrink-0">
                                                        <MapPin className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Address</p>
                                                        <p className="text-sm font-semibold text-gray-900 dark:text-white break-words">{companyInfo.address}</p>
                                                    </div>
                                                </div>
                                            )}
                                            {companyInfo.website && (
                                                <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <div className="p-2 bg-primary-100 dark:bg-primary-900/40 rounded-lg flex-shrink-0">
                                                        <Globe className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Website</p>
                                                        <a
                                                            href={companyInfo.website}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="text-sm font-semibold text-primary-600 dark:text-primary-400 hover:underline break-all"
                                                        >
                                                            {companyInfo.website}
                                                            <ExternalLink className="w-3 h-3 inline-block ml-1" />
                                                        </a>
                                                    </div>
                                                </div>
                                            )}
                                            {companyInfo.contactPerson && (
                                                <div className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                                                    <div className="p-2 bg-primary-100 dark:bg-primary-900/40 rounded-lg flex-shrink-0">
                                                        <Mail className="w-5 h-5 text-primary-600 dark:text-primary-400" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Contact Person</p>
                                                        <p className="text-sm font-semibold text-gray-900 dark:text-white break-words">
                                                            {companyInfo.contactPerson}
                                                            {companyInfo.contactDesignation && ` - ${companyInfo.contactDesignation}`}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="bg-gray-50 dark:bg-gray-700/30 rounded-lg p-6 text-center">
                                            <Building2 className="w-12 h-12 text-gray-400 dark:text-gray-500 mx-auto mb-3" />
                                            <p className="text-gray-600 dark:text-gray-400">Additional company information is not available.</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {showQuickApplyModal && job && (
                <QuickApplyModal
                    job={job}
                    onClose={() => setShowQuickApplyModal(false)}
                    onSuccess={() => {
                        setShowQuickApplyModal(false)
                        setHasApplied(true)
                        void (async () => {
                            try {
                                const completion = await profileService.getProfileCompletion()
                                if (shouldShowPostApplySkillsNudge(completion)) {
                                    setShowSkillsNudge(true)
                                }
                            } catch {
                                // Skip nudge if we can't verify
                            }
                        })()
                    }}
                    onCampusDriveInterestSubmitted={handleCampusDriveInterestFromQuickApply}
                />
            )}

            <PostQuickApplySkillsNudgeDialog
                isOpen={showSkillsNudge}
                onClose={() => setShowSkillsNudge(false)}
            />

            <CampusDriveInterestModal
                isOpen={showCampusDriveInterestModal}
                onClose={() => {
                    if (campusDriveInterestSubmitting) return
                    setShowCampusDriveInterestModal(false)
                }}
                onStillInterested={handleCampusDriveStillInterested}
                isSubmitting={campusDriveInterestSubmitting}
                message={getJobInterestModalCopy(interestModalKind).message}
                confirmLabel={getJobInterestModalCopy(interestModalKind).confirmLabel}
                title={getJobInterestModalCopy(interestModalKind).title}
            />
        </div>
    )
}
