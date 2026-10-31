class AgentRequest(BaseModel):
    task: str = Field(min_length=3, max_length=1000)
    habitat: str = "moon_base"
    family: ModelFamily | None = None
    inputs: dict[str, float | str | None] | None = None
