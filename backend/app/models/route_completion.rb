class RouteCompletion < ApplicationRecord
  REPEAT_INTERVAL = 1.day

  belongs_to :user
  belongs_to :route

  def self.record(user:, route:)
    return false if where(user: user, route: route).where(created_at: REPEAT_INTERVAL.ago..).exists?

    transaction do
      route.increment!(:times_completed)
      create!(user: user, route: route)
    end
    true
  end
end
