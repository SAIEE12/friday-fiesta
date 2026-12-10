from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field


ChoiceType = Literal["veg", "non_veg", "not_coming", "egg"]
RoleType = Literal["engineer", "management", "others"]


class EmployeePublic(BaseModel):
    id: int
    name: str
    default_diet: str | None = None

    model_config = {"from_attributes": True}


class EmployeeAdmin(BaseModel):
    id: int
    name: str
    role: str
    default_diet: str | None = None
    phone: str | None = None
    is_active: bool
    hide_from_leaderboard: bool = False
    created_at: datetime

    model_config = {"from_attributes": True}


class EmployeeCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    role: RoleType = "engineer"
    default_diet: ChoiceType | None = None
    phone: str | None = Field(default=None, max_length=30)
    is_active: bool = True


class EmployeeUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    role: RoleType | None = None
    default_diet: ChoiceType | None = None
    phone: str | None = Field(default=None, max_length=30)
    is_active: bool | None = None
    hide_from_leaderboard: bool | None = None


class EmployeeImportRequest(BaseModel):
    csv_text: str


class VoteRequest(BaseModel):
    employee_id: int
    choice: ChoiceType


class AdminVoteOverrideRequest(BaseModel):
    poll_id: int
    employee_id: int
    choice: ChoiceType


class PollCounts(BaseModel):
    veg: int
    non_veg: int
    not_coming: int
    not_voted: int


class PollPublicResponse(BaseModel):
    id: int
    poll_date: date
    closes_at: datetime
    status: str
    counts: PollCounts


class PollCreateRequest(BaseModel):
    poll_date: date | None = None
    closes_at: datetime | None = None
    ignored_employee_ids: list[int] = Field(default_factory=list)


class PollUpdateRequest(BaseModel):
    poll_date: date | None = None
    closes_at: datetime | None = None
    status: Literal["open", "closed"] | None = None
    ignored_employee_ids: list[int] | None = None


class VoteDetail(BaseModel):
    employee_id: int
    employee_name: str
    choice: str
    updated_at: datetime


class PollDetailsResponse(BaseModel):
    id: int
    poll_date: date
    closes_at: datetime
    status: str
    counts: PollCounts
    votes: list[VoteDetail]
    non_voters: list[EmployeeAdmin]
    caterer_summary: str


class ConductorOut(BaseModel):
    id: int
    name: str


class FunFridayOut(BaseModel):
    id: int
    event_date: date
    is_auto: bool
    is_cancelled: bool
    activity_name: str | None = None
    activity_description: str | None = None
    start_time: str
    announced: bool
    conductors: list[ConductorOut]


class FunFridayCreateUpdate(BaseModel):
    event_date: date
    is_cancelled: bool = False
    activity_name: str | None = None
    activity_description: str | None = None
    start_time: str = "16:00"
    conductor_ids: list[int] = Field(default_factory=list)


class RandomPickRequest(BaseModel):
    fun_friday_id: int


class AdminLoginRequest(BaseModel):
    pin: str = Field(..., min_length=4, max_length=12)


class SettingsUpdateRequest(BaseModel):
    auto_create_day: str | None = None
    auto_create_time: str | None = None
    poll_close_time: str | None = None
    fun_friday_start_time: str | None = None
    reminder_time: str | None = None
    no_repeat_events: str | None = None
    public_app_url: str | None = None
    message_link_text: str | None = Field(default=None, max_length=120)
    enable_snack_catch: str | None = None
    msg_poll_open: str | None = None
    msg_reminder: str | None = None
    msg_final_count: str | None = None
    msg_fun_friday: str | None = None
    new_admin_pin: str | None = Field(default=None, min_length=4, max_length=12)


class GameScoreSubmit(BaseModel):
    employee_id: int
    score: int = Field(..., ge=-500, le=1000)
    duration_sec: float = Field(..., ge=10, le=90)
    catches: int = Field(..., ge=0, le=500)


class GameScoreResult(BaseModel):
    score: int
    is_personal_best: bool
    rank: int | None = None
    week_start: date


class LeaderboardEntry(BaseModel):
    rank: int
    employee_id: int
    employee_name: str
    best_score: int


class NotificationOut(BaseModel):
    id: int
    type: str
    message: str
    created_at: datetime
    is_read: bool

    model_config = {"from_attributes": True}
