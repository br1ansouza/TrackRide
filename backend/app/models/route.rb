class Route < ApplicationRecord
  belongs_to :user
  has_many :route_stops, -> { order(:sort_order) }, dependent: :destroy
  has_many :route_likes, dependent: :destroy
  has_many :route_completions, dependent: :destroy
  accepts_nested_attributes_for :route_stops, allow_destroy: true

  validates :client_id, format: { with: /\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\z/i }, allow_nil: true
  NAME_MAX_LENGTH = 500
  PLACE_NAME_MAX_LENGTH = 250
  MAX_STOPS = 30
  MAX_PATH_POINTS = 20_000
  SCORE_RANGE = (0..100)

  validates :name, presence: true, length: { maximum: NAME_MAX_LENGTH }
  validates :origin_name, presence: true, length: { maximum: PLACE_NAME_MAX_LENGTH }
  validates :destination_name, presence: true, length: { maximum: PLACE_NAME_MAX_LENGTH }
  validates :score, numericality: { only_integer: true, in: SCORE_RANGE }, allow_nil: true
  validate :route_stops_within_limit
  validates :origin_coords, presence: true
  validates :destination_coords, presence: true

  scope :by_user, ->(user) { where(user: user) }
  scope :publicly_visible, -> { where(public: true) }
  scope :recent, -> { order(created_at: :desc) }

  private

  def route_stops_within_limit
    kept = route_stops.reject(&:marked_for_destruction?)
    errors.add(:route_stops, "excede o limite de #{MAX_STOPS} paradas") if kept.size > MAX_STOPS
  end
end
