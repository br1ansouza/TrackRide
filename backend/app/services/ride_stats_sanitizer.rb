# Keeps only the known numeric fields of a recorded trip summary, so the JSON
# column never stores arbitrary client data.
class RideStatsSanitizer
  NUMBERS = %w[started_at ended_at moving_minutes stopped_minutes average_moving_kmh max_speed_kmh].freeze
  STOP_NUMBERS = %w[started_at duration_minutes distance_km lat lon].freeze
  PLANNED_NUMBERS = %w[distance_km minutes].freeze
  WEATHER_NUMBERS = %w[min_temp max_temp rainy_stretches].freeze
  MAX_STOPS = 30

  def self.call(raw)
    source = to_hash(raw)
    return nil if source.blank?

    stats = numbers(source, NUMBERS)
    stats["stops"] = Array(source["stops"]).first(MAX_STOPS).filter_map { |stop| numbers(to_hash(stop), STOP_NUMBERS).presence }
    planned = numbers(to_hash(source["planned"]), PLANNED_NUMBERS)
    weather = numbers(to_hash(source["weather"]), WEATHER_NUMBERS)
    stats["planned"] = planned if planned.present?
    stats["weather"] = weather if weather.present?
    stats
  end

  def self.to_hash(value)
    value = value.to_unsafe_h if value.respond_to?(:to_unsafe_h)
    value.is_a?(Hash) ? value.stringify_keys : {}
  end

  def self.numbers(source, keys)
    keys.each_with_object({}) do |key, result|
      value = source[key]
      result[key] = value if value.is_a?(Numeric) && value.finite?
    end
  end

  private_class_method :to_hash, :numbers
end
