class User < ApplicationRecord
  has_secure_password
  has_many :routes, dependent: :destroy
  has_many :route_likes, dependent: :destroy
  has_many :route_completions, dependent: :destroy

  enum :riding_preference, { calm: 0, mixed: 1, sport: 2 }

  NAME_MAX_LENGTH = 80
  EMAIL_MAX_LENGTH = 254
  RESERVED_EMAIL_DOMAIN = "trackride.com"
  UNKNOWN_ACCOUNT_DIGEST = BCrypt::Password.create(SecureRandom.hex(16), cost: ActiveModel::SecurePassword.min_cost ? BCrypt::Engine::MIN_COST : BCrypt::Engine.cost)

  before_validation :normalize_email, if: :email_changed?

  validates :name, presence: true
  validates :name, length: { maximum: NAME_MAX_LENGTH }, if: :name_changed?
  validates :email, presence: true, uniqueness: { case_sensitive: false }, format: { with: URI::MailTo::EMAIL_REGEXP }
  validates :email, length: { maximum: EMAIL_MAX_LENGTH }, if: :email_changed?
  validates :password, length: { minimum: 6 }, if: :password_digest_changed?
  validates :fuel_range_km, numericality: { only_integer: true, greater_than_or_equal_to: 30, less_than_or_equal_to: 1000 }, allow_nil: true

  def self.find_by_normalized_email(email)
    return nil if email.blank?
    where("lower(email) = ?", email.to_s.strip.downcase).order(:id).first
  end

  def self.authenticate_with(email:, password:)
    user = find_by_normalized_email(email)
    return user if user&.authenticate(password)

    BCrypt::Password.new(UNKNOWN_ACCOUNT_DIGEST).is_password?(password.to_s) unless user
    nil
  end

  def self.reserved_email?(email)
    email.to_s.strip.downcase.end_with?("@#{RESERVED_EMAIL_DOMAIN}")
  end

  def community_account?
    self.class.reserved_email?(email)
  end

  def self.find_by_reset_token(raw_token)
    return nil if raw_token.blank?
    find_by(reset_password_token: Digest::SHA256.hexdigest(raw_token))
  end

  def generate_reset_token!
    raw_token = SecureRandom.urlsafe_base64(32)
    update!(
      reset_password_token: Digest::SHA256.hexdigest(raw_token),
      reset_password_sent_at: Time.current
    )
    raw_token
  end

  def reset_token_valid?
    reset_password_sent_at.present? && reset_password_sent_at > 2.hours.ago
  end

  def clear_reset_token!
    update!(reset_password_token: nil, reset_password_sent_at: nil)
  end

  private

  def normalize_email
    self.email = email.to_s.strip.downcase
  end
end
